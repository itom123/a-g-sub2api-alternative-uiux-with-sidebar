package handler

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

func (h *GatewayHandler) pinnedOpenAIModels(c *gin.Context, group *service.Group) {
	if c.Request.Context().Err() != nil {
		return
	}
	if h.openAIGatewayService == nil {
		writeOpenAIModelsError(c, http.StatusInternalServerError, "api_error", "OpenAI model discovery is not configured")
		return
	}
	etag := c.GetHeader("If-None-Match")
	if c.Param("model") != "" {
		etag = "" // A collection ETag cannot validate a single-model representation.
	}
	response, account, err := h.openAIGatewayService.FetchPinnedOpenAIModelsList(
		c.Request.Context(), group, h.maxAccountSwitches, etag,
	)
	if c.Request.Context().Err() != nil {
		return
	}
	if err != nil {
		if errors.Is(err, service.ErrNoPinnedCodexModelsAccounts) {
			writeOpenAIModelsError(c, http.StatusServiceUnavailable, "upstream_error", "No available OpenAI model discovery accounts")
			return
		}
		writeOpenAIModelsError(c, infraerrors.Code(err), "upstream_error", infraerrors.Message(err))
		return
	}
	setOpsSelectedAccount(c, account.ID, account.Platform)
	writeOpenAIModelsResponse(c, response)
}

func desktopPinnedCatalogue(body []byte, images []string) ([]byte, error) {
	var list struct {
		Data []map[string]any `json:"data"`
	}
	if len(body) > 2<<20 || json.Unmarshal(body, &list) != nil || list.Data == nil {
		return nil, errors.New("invalid desktop model list")
	}
	data := make([]map[string]any, 0, len(list.Data)+len(images))
	seen := map[string]bool{}
	for _, item := range list.Data {
		id, _ := item["id"].(string)
		// JSON decoding into structs accepts case-insensitive names. Never
		// allow e.g. an extra "ID" to replace the filtered public alias.
		for field := range item {
			switch field {
			case "id", "display_name", "supported_endpoints", "supports_image_generation",
				"supports_tools", "supports_streaming", "supports_vision", "supports_reasoning",
				"input_modalities", "output_modalities", "context_window", "max_context_window",
				"max_output_tokens", "reasoning_efforts", "default_reasoning_effort":
			default:
				delete(item, field)
			}
		}
		image, _ := item["supports_image_generation"].(bool)
		if modalities, ok := item["output_modalities"].([]any); ok {
			for _, m := range modalities {
				if m == "image" {
					image = true
				}
			}
		}
		if id == "" || seen[id] {
			return nil, errors.New("invalid desktop model id")
		}
		if endpoints, present := item["supported_endpoints"]; present {
			chat := false
			values, ok := endpoints.([]any)
			if !ok {
				return nil, errors.New("invalid desktop endpoints")
			}
			for _, endpoint := range values {
				chat = chat || endpoint == "/v1/chat/completions"
				image = image || endpoint == "/v1/images/generations"
			}
			if !chat {
				continue
			}
		}
		if image || service.IsGPTImageGenerationModel(id) {
			continue
		}
		seen[id] = true
		data = append(data, item)
	}
	for _, id := range images {
		if seen[id] {
			continue
		}
		seen[id] = true
		data = append(data, map[string]any{"id": id, "object": "model", "owned_by": "openai", "supported_endpoints": []string{"/v1/images/generations"}, "supports_image_generation": true, "output_modalities": []string{"image"}})
	}
	return json.Marshal(map[string]any{"object": "list", "data": data})
}

func writeOpenAIModelsError(c *gin.Context, status int, errorType, message string) {
	c.JSON(status, gin.H{"error": gin.H{"type": errorType, "message": message}})
}

func writeOpenAIModelsResponse(c *gin.Context, manifest *service.OpenAIModelsResponse) {
	if c.Param("model") != "" {
		writeRetrievedModel(c, manifest.Body)
		return
	}
	if manifest.ETag != "" {
		c.Header("ETag", manifest.ETag)
	}
	if manifest.NotModified {
		c.Status(http.StatusNotModified)
		c.Writer.WriteHeaderNow()
		return
	}
	c.Data(http.StatusOK, "application/json", manifest.Body)
}

// Both discovery endpoints consume the same final catalogue, after group/platform
// selection and allowlist filtering. Preserve every field on the selected entry.
func writeModelsListResponse(c *gin.Context, models any) {
	response := gin.H{"object": "list", "data": models}
	if c.Param("model") == "" {
		c.JSON(http.StatusOK, response)
		return
	}
	body, err := json.Marshal(response)
	if err != nil {
		writeOpenAIModelsError(c, http.StatusInternalServerError, "api_error", "Failed to encode model catalogue")
		return
	}
	writeRetrievedModel(c, body)
}

func writeRetrievedModel(c *gin.Context, body []byte) {
	var catalog struct {
		Data []json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal(body, &catalog); err != nil {
		writeOpenAIModelsError(c, http.StatusBadGateway, "upstream_error", "Invalid model catalogue")
		return
	}
	modelID := c.Param("model")
	for _, raw := range catalog.Data {
		var model map[string]json.RawMessage
		if err := json.Unmarshal(raw, &model); err != nil {
			writeOpenAIModelsError(c, http.StatusBadGateway, "upstream_error", "Invalid model catalogue entry")
			return
		}
		var id string
		if err := json.Unmarshal(model["id"], &id); err != nil {
			writeOpenAIModelsError(c, http.StatusBadGateway, "upstream_error", "Invalid model catalogue ID")
			return
		}
		if id == modelID {
			c.Data(http.StatusOK, "application/json", raw)
			return
		}
	}
	c.JSON(http.StatusNotFound, gin.H{"error": gin.H{
		"type": "invalid_request_error", "code": "model_not_found", "param": "model",
		"message": fmt.Sprintf("Model %q does not exist or is not available for this group", modelID),
	}})
}
