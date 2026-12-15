package harness

import (
	"bytes"
	"encoding/json"
	"errors"
	"time"
	"unicode/utf8"
)

var errPrivateResponse = errors.New("managed response unavailable")

type privateObject map[string]json.RawMessage

func responseObject(raw []byte) (privateObject, error) {
	var value privateObject
	if !utf8.Valid(raw) || json.Unmarshal(raw, &value) != nil || value == nil {
		return nil, errPrivateResponse
	}
	if rawError, ok := value["error"]; ok && !bytes.Equal(bytes.TrimSpace(rawError), []byte("null")) {
		return nil, errPrivateResponse
	}
	return value, nil
}

// Project each object at the employee boundary. Arbitrary provider extensions,
// including nested billing data, are never copied into the reconstructed DTO.
func projectStrings(in, out privateObject, names ...string) error {
	for _, name := range names {
		if raw, ok := in[name]; ok {
			var value *string
			if json.Unmarshal(raw, &value) != nil {
				return errPrivateResponse
			}
			out[name] = raw
		}
	}
	return nil
}

func projectCounts(in, out privateObject, names ...string) error {
	for _, name := range names {
		if raw, ok := in[name]; ok {
			var value int64
			if json.Unmarshal(raw, &value) != nil || value < 0 || bytes.Equal(bytes.TrimSpace(raw), []byte("null")) {
				return errPrivateResponse
			}
			out[name] = raw
		}
	}
	return nil
}

func setPrivateValue(out privateObject, name string, value any) {
	out[name], _ = json.Marshal(value)
}

func projectUsage(raw []byte) ([]byte, error) {
	in, err := responseObject(raw)
	if err != nil {
		return nil, err
	}
	out := privateObject{}
	if err := projectCounts(in, out, "prompt_tokens", "completion_tokens", "total_tokens", "input_tokens", "output_tokens"); err != nil {
		return nil, err
	}
	for _, name := range []string{"prompt_tokens_details", "completion_tokens_details", "input_tokens_details", "output_tokens_details"} {
		if value, ok := in[name]; ok && !bytes.Equal(bytes.TrimSpace(value), []byte("null")) {
			details, err := responseObject(value)
			if err != nil {
				return nil, err
			}
			clean := privateObject{}
			if err := projectCounts(details, clean, "cached_tokens", "audio_tokens", "text_tokens", "image_tokens", "reasoning_tokens", "accepted_prediction_tokens", "rejected_prediction_tokens"); err != nil {
				return nil, err
			}
			setPrivateValue(out, name, clean)
		}
	}
	return json.Marshal(out)
}

func projectFunction(raw []byte, custom bool) ([]byte, error) {
	in, err := responseObject(raw)
	if err != nil {
		return nil, err
	}
	out := privateObject{}
	argument := "arguments"
	if custom {
		argument = "input"
	}
	if err := projectStrings(in, out, "name", argument); err != nil {
		return nil, err
	}
	return json.Marshal(out)
}

func projectTools(raw []byte) ([]byte, error) {
	var tools []json.RawMessage
	if json.Unmarshal(raw, &tools) != nil {
		return nil, errPrivateResponse
	}
	out := make([]privateObject, 0, len(tools))
	for _, value := range tools {
		in, err := responseObject(value)
		if err != nil {
			return nil, err
		}
		clean := privateObject{}
		if projectCounts(in, clean, "index") != nil || projectStrings(in, clean, "id", "type") != nil {
			return nil, errPrivateResponse
		}
		for _, name := range []string{"function", "custom"} {
			if value, ok := in[name]; ok {
				clean[name], err = projectFunction(value, name == "custom")
				if err != nil {
					return nil, err
				}
			}
		}
		out = append(out, clean)
	}
	return json.Marshal(out)
}

func projectContent(raw []byte) ([]byte, error) {
	var plain *string
	if json.Unmarshal(raw, &plain) == nil {
		return raw, nil // Model text, including money words and tool JSON, is content.
	}
	var parts []json.RawMessage
	if json.Unmarshal(raw, &parts) != nil {
		return nil, errPrivateResponse
	}
	out := make([]privateObject, 0, len(parts))
	for _, value := range parts {
		in, err := responseObject(value)
		if err != nil {
			return nil, err
		}
		var kind string
		if json.Unmarshal(in["type"], &kind) != nil {
			return nil, errPrivateResponse
		}
		clean := privateObject{}
		setPrivateValue(clean, "type", kind)
		switch kind {
		case "text", "output_text", "refusal":
			if err := projectStrings(in, clean, "text", "refusal"); err != nil {
				return nil, err
			}
		case "image_url":
			image, err := responseObject(in["image_url"])
			if err != nil {
				return nil, err
			}
			item := privateObject{}
			if err := projectStrings(image, item, "url", "detail"); err != nil {
				return nil, err
			}
			setPrivateValue(clean, "image_url", item)
		default:
			return nil, errPrivateResponse
		}
		out = append(out, clean)
	}
	return json.Marshal(out)
}

func projectMessage(raw []byte) ([]byte, error) {
	in, err := responseObject(raw)
	if err != nil {
		return nil, err
	}
	out := privateObject{}
	if err := projectStrings(in, out, "role", "reasoning_content", "reasoning", "refusal"); err != nil {
		return nil, err
	}
	if raw, ok := in["role"]; ok {
		var role string
		if json.Unmarshal(raw, &role) != nil || role != "assistant" && role != "tool" && role != "function" {
			return nil, errPrivateResponse
		}
	}
	if value, ok := in["content"]; ok {
		out["content"], err = projectContent(value)
		if err != nil {
			return nil, err
		}
	}
	if value, ok := in["tool_calls"]; ok {
		out["tool_calls"], err = projectTools(value)
		if err != nil {
			return nil, err
		}
	}
	if value, ok := in["function_call"]; ok {
		out["function_call"], err = projectFunction(value, false)
		if err != nil {
			return nil, err
		}
	}
	if value, ok := in["annotations"]; ok {
		out["annotations"], err = projectAnnotations(value)
		if err != nil {
			return nil, err
		}
	}
	// Audio is model output. Only its protocol fields may accompany the data.
	if value, ok := in["audio"]; ok && !bytes.Equal(bytes.TrimSpace(value), []byte("null")) {
		audio, err := responseObject(value)
		if err != nil {
			return nil, err
		}
		clean := privateObject{}
		if projectStrings(audio, clean, "id", "data", "transcript") != nil || projectCounts(audio, clean, "expires_at") != nil {
			return nil, errPrivateResponse
		}
		setPrivateValue(out, "audio", clean)
	}
	return json.Marshal(out)
}

func projectAnnotations(raw []byte) ([]byte, error) {
	var values []json.RawMessage
	if json.Unmarshal(raw, &values) != nil {
		return nil, errPrivateResponse
	}
	out := make([]privateObject, 0, len(values))
	for _, value := range values {
		in, err := responseObject(value)
		if err != nil {
			return nil, err
		}
		var kind string
		_ = json.Unmarshal(in["type"], &kind)
		if kind != "url_citation" {
			continue
		}
		citation, err := responseObject(in["url_citation"])
		if err != nil {
			return nil, err
		}
		clean := privateObject{}
		if projectStrings(citation, clean, "url", "title") != nil || projectCounts(citation, clean, "start_index", "end_index") != nil {
			return nil, errPrivateResponse
		}
		item := privateObject{}
		setPrivateValue(item, "type", kind)
		setPrivateValue(item, "url_citation", clean)
		out = append(out, item)
	}
	return json.Marshal(out)
}

type privateLogprob struct {
	Token       string           `json:"token"`
	Logprob     float64          `json:"logprob"`
	Bytes       []int            `json:"bytes"`
	TopLogprobs []privateLogprob `json:"top_logprobs,omitempty"`
}

func projectLogprobs(raw []byte) ([]byte, error) {
	if bytes.Equal(bytes.TrimSpace(raw), []byte("null")) {
		return raw, nil
	}
	var value struct {
		Content []privateLogprob `json:"content,omitempty"`
		Refusal []privateLogprob `json:"refusal,omitempty"`
	}
	if json.Unmarshal(raw, &value) != nil {
		return nil, errPrivateResponse
	}
	return json.Marshal(value)
}

func (w *privacyWriter) projectChat(in privateObject) ([]byte, error) {
	if kind, ok := in["type"]; ok {
		var value string
		if json.Unmarshal(kind, &value) != nil || value != "chat.completion" && value != "chat.completion.chunk" {
			return nil, errPrivateResponse
		}
	}
	var choices []json.RawMessage
	if json.Unmarshal(in["choices"], &choices) != nil || choices == nil {
		return nil, errPrivateResponse
	}
	out := privateObject{}
	cleanChoices := make([]privateObject, 0, len(choices))
	for _, value := range choices {
		choice, err := responseObject(value)
		if err != nil {
			return nil, err
		}
		clean := privateObject{}
		if projectCounts(choice, clean, "index") != nil || projectStrings(choice, clean, "finish_reason") != nil {
			return nil, errPrivateResponse
		}
		var reason *string
		if value, ok := clean["finish_reason"]; ok {
			_ = json.Unmarshal(value, &reason)
			if reason != nil && *reason != "stop" && *reason != "length" && *reason != "tool_calls" && *reason != "function_call" && *reason != "content_filter" {
				return nil, errPrivateResponse
			}
		}
		for _, name := range []string{"message", "delta"} {
			if value, ok := choice[name]; ok {
				clean[name], err = projectMessage(value)
				if err != nil {
					return nil, err
				}
			}
		}
		if value, ok := choice["logprobs"]; ok {
			clean["logprobs"], err = projectLogprobs(value)
			if err != nil {
				return nil, err
			}
		}
		cleanChoices = append(cleanChoices, clean)
	}
	setPrivateValue(out, "choices", cleanChoices)
	if _, ok := in["id"]; ok {
		setPrivateValue(out, "id", w.responseID())
	}
	if _, ok := in["model"]; ok && w.model != "" {
		setPrivateValue(out, "model", w.model)
	}
	if _, ok := in["created"]; ok {
		if w.created == 0 {
			w.created = time.Now().Unix()
		}
		setPrivateValue(out, "created", w.created)
	}
	if _, ok := in["object"]; ok {
		kind := "chat.completion"
		if w.stream() {
			kind += ".chunk"
		}
		setPrivateValue(out, "object", kind)
	}
	if value, ok := in["usage"]; ok && !bytes.Equal(bytes.TrimSpace(value), []byte("null")) {
		var err error
		out["usage"], err = projectUsage(value)
		if err != nil {
			return nil, err
		}
	}
	return json.Marshal(out)
}

func (w *privacyWriter) projectResponse(raw []byte) ([]byte, error) {
	in, err := responseObject(raw)
	if err != nil {
		return nil, err
	}
	switch w.path {
	case "/v1/models":
		// Re-encode only the verified request's typed employee projection.
		// Neither a provider response nor a legacy writer may supply it.
		if w.catalog != nil {
			return w.catalog.ManagedResponse(raw)
		}
		if _, exists := in["ag_catalog"]; exists {
			return nil, errPrivateResponse
		}
		var models []json.RawMessage
		if json.Unmarshal(in["data"], &models) != nil || models == nil {
			return nil, errPrivateResponse
		}
		out := make([]privateObject, 0, len(models))
		for _, raw := range models {
			model, err := responseObject(raw)
			if err != nil {
				return nil, err
			}
			var id string
			if json.Unmarshal(model["id"], &id) != nil || id == "" {
				return nil, errPrivateResponse
			}
			item := privateObject{}
			setPrivateValue(item, "id", id)
			setPrivateValue(item, "object", "model")
			setPrivateValue(item, "owned_by", "managed")
			if err := projectCounts(model, item, "context_window", "max_output_tokens"); err != nil {
				return nil, err
			}
			for name, allowed := range map[string]map[string]bool{
				"supported_endpoints": {"/v1/chat/completions": true, "/v1/images/generations": true},
				"output_modalities":   {"text": true, "image": true, "audio": true},
				"reasoning_efforts":   {"none": true, "minimal": true, "low": true, "medium": true, "high": true, "xhigh": true, "max": true},
			} {
				if value, ok := model[name]; ok {
					var list []string
					if json.Unmarshal(value, &list) != nil {
						return nil, errPrivateResponse
					}
					clean := make([]string, 0, len(list))
					for _, value := range list {
						if allowed[value] {
							clean = append(clean, value)
						}
					}
					setPrivateValue(item, name, clean)
				}
			}
			if raw, ok := model["supports_image_generation"]; ok {
				var enabled bool
				if json.Unmarshal(raw, &enabled) != nil {
					return nil, errPrivateResponse
				}
				setPrivateValue(item, "supports_image_generation", enabled)
			}
			out = append(out, item)
		}
		return json.Marshal(struct {
			Object string          `json:"object"`
			Data   []privateObject `json:"data"`
		}{"list", out})
	case "/v1/images/generations":
		var data []json.RawMessage
		if json.Unmarshal(in["data"], &data) != nil || len(data) == 0 {
			return nil, errPrivateResponse
		}
		out := make([]privateObject, 0, len(data))
		for _, value := range data {
			item, err := responseObject(value)
			if err != nil {
				return nil, err
			}
			clean := privateObject{}
			if err := projectStrings(item, clean, "b64_json", "revised_prompt"); err != nil {
				return nil, err
			}
			var image string
			if json.Unmarshal(clean["b64_json"], &image) != nil || image == "" {
				return nil, errPrivateResponse
			}
			out = append(out, clean)
		}
		result := privateObject{}
		setPrivateValue(result, "created", time.Now().Unix())
		setPrivateValue(result, "data", out)
		if value, ok := in["usage"]; ok && !bytes.Equal(bytes.TrimSpace(value), []byte("null")) {
			result["usage"], err = projectUsage(value)
			if err != nil {
				return nil, err
			}
		}
		return json.Marshal(result)
	default:
		return w.projectChat(in)
	}
}
