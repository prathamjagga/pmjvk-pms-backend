## File Upload API (Files)

This API allows clients to upload a single file and returns the public URL for that file.  
Files are stored under `uploads/files/<year>/<month>/` and served statically via `/uploads`.

---

### Endpoint

- **Method**: `POST`  
- **URL**: `http://localhost:3000/api/v1/files/upload`  
- **Auth**: _None_ (uses generic upload, not tied to a project/user)  
- **Content-Type**: `multipart/form-data`  
- **Field name**: `file`

---

### Request – Example (Linux/macOS, Git Bash, WSL)

```sh
curl --location 'http://localhost:3000/api/v1/files/upload' \
  --form 'file=@"/absolute/path/to/your-file.pdf"'
```

You can upload any file type (PDF, image, etc.) – the server will generate a unique name and store it under:

```text
uploads/files/<YEAR>/<MM>/<generated-file-name.ext>
```

---

### Request – Example (Windows PowerShell)

```powershell
curl.exe --location "http://localhost:3000/api/v1/files/upload" `
  --form "file=@C:\path\to\your-file.pdf"
```

Make sure to use an absolute path to the file.

---

### Successful Response (200)

```js
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": {
    "path": "http://localhost:3000/uploads/files/2026/02/1771484115190-your-file.pdf"
  }
}
```

- **`data.path`**: Full public URL to the uploaded file.
  - This is the value you should store in `attachments[].path` when calling the project create/update APIs.

---

### Error Responses

**No file sent:**
```js
{
  "statusCode": "400",
  "statusMessage": "Request Error",
  "data": "No file uploaded"
}
```

**Internal error (disk, etc.):**
```js
{
  "statusCode": "500",
  "statusMessage": "Server Error",
  "data": "Internal Server Error"
}
```

---

### Typical Flow with Projects

1. **Upload file** using the File Upload API:  
   - Receive `data.path` (e.g. `http://localhost:3000/uploads/files/2026/02/1771484115190-dpr.pdf`)
2. **Create or update project** and pass this in the `attachments` array:

```json
{
  "projectName": "Example Project",
  "...": "...",
  "attachments": [
    {
      "name": "DPR Document",
      "path": "http://localhost:3000/uploads/files/2026/02/1771484115190-dpr.pdf",
      "attachmentType": "document"
    }
  ]
}
```

On **update**, to modify existing attachments, include their `Id`:

```json
{
  "attachments": [
    {
      "Id": "existingAttachmentId",
      "name": "Updated DPR Document",
      "path": "http://localhost:3000/uploads/files/2026/02/1771484115190-dpr-v2.pdf",
      "attachmentType": "document"
    },
    {
      "name": "New Site Image",
      "path": "http://localhost:3000/uploads/files/2026/02/1771484115192-site-new.jpg",
      "attachmentType": "image"
    }
  ]
}
```

