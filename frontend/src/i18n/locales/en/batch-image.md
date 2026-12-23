---
name: ag-batch-image
description: Submit Gemini or Vertex prompts in batches, download results and retry failed items.
---

Use the batch image API for this task. Read the request and the files that the user supplies. Ask only for missing decisions.

Default endpoint
{{endpoint}}

Prepare the job

1. Keep each prompt in full and in order. Assign a stable custom_id such as img_001 or img_002.
2. Use the task name in the request or context. If there is no name, use the current time.
3. Find the output directory in the request or context. Ask where to save the results if this is unclear.
4. Add the output_count values to get expected_output_count. The default is 1. Each prompt can produce up to 4 images. The system creates a separate item for each output. Split jobs that would produce more than 200 images.
5. Attach each reference image to the prompt that uses it. Reference images count as inputs. Gemini 2.5 Flash Image accepts up to 3 references per prompt. Gemini 3 Pro Image accepts up to 14. The server also limits each job to 1,000 references after expansion and 128 MB of decoded inline images. Split large jobs well before those limits.
6. Each repetition uses input tokens for the reference images. For large or repeated references, use a gs:// file_uri when available or split the job.
7. Find the available batch image keys and models. Use the requested model if the key supports it. Otherwise use the default or first available model. Keep internal provider names private.
8. Use the API to submit the job, check progress and download the results.

API requests

- List models     GET  {{batchUrl}}/models
- Submit          POST {{batchUrl}}
- Check status    GET  {{batchUrl}}/{id}
- List items      GET  {{batchUrl}}/{id}/items
- Download        GET  {{batchUrl}}/{id}/download
- Cancel          POST {{batchUrl}}/{id}/cancel

Example request

{
  "model": "<available model>",
  "task_name": "<task name or current time>",
  "image_size": "1K",
  "response_mime_type": "image/png",
  "items": [
    {
      "custom_id": "img_001",
      "prompt": "<first prompt in full>",
      "output_count": 1,
      "reference_images": [
        {
          "id": "face",
          "type": "subject",
          "mime_type": "image/png",
          "data": "<base64 only, omit the data URL prefix>"
        }
      ]
    }
  ]
}

Privacy and recovery

- Keep API keys out of files, commits, logs, recovery records and replies.
- Keep image data out of logs, public files and replies. If the request JSON contains base64 data, keep it in the chosen output directory. Do not commit it. Record only the file names, roles and count of reference images and the path to the request JSON.
- Immediately after submission, save a local recovery file such as batch-image-resume.json in the output directory.
- Include endpoint, task_name, batch_id, model, output_dir, request_file, submitted_at, last_status, status_url, items_url, download_url, prompt_count and expected_output_count. Keep a mapping from custom_id to prompt or the path to the original request JSON for retries.
- After each check, update last_checked_at, last_status, the success and failure counts, the actual charge and the error summary. Use the file to resume checks, downloads or retries after an interruption.

Progress and results

- Wait 20 to 30 seconds before the first status check. While queued, wait 60 to 120 seconds between checks. After three consecutive queued responses, stop checking, save the record and tell the user the job is still queued.
- While running, check about once a minute. Wait longer under load or for a large job. During processing_results, check every 20 to 45 seconds.
- On completion, report the task name, batch ID, success count, failure count, actual charge and output path.
- Download only successful images. For failures, report custom_id, error code, source and a short reason. Retry only the failed items. If their original prompts are unavailable, explain why automatic retry is unavailable and ask for the missing prompts.
- Charges and holds depend on output images. There is no separate charge for references. Repeated references can use additional upstream input tokens and temporary storage.
- Before cancellation, tell the user that images already recorded as successful remain billable. The service releases the rest of the hold.
- Load previews on request. Do not fetch image content for the whole list.
