## Users API – cURL Request & Response

Base URL: `http://localhost:3000/api/v1/user`

All endpoints (except login) require authentication via your existing auth middleware (bearer token header).

---

## 1. Create User – `POST /user`

Creates a new user with a hashed password.

### Request

```sh
curl --location 'http://localhost:3000/api/v1/user' \
--header 'Content-Type: application/json' \
--header 'Authorization: Bearer <JWT_TOKEN>' \
--data-raw '{
  "firstName": "Alice",
  "lastName": "Admin",
  "email": "alice.admin@example.com",
  "phoneNumber": "9990000100",
  "password": "Password@123",
  "roleId": "roleIdForAdmin",
  "stateId": "stateId123",
  "districtId": "districtId123",
  "blockId": "blockId123",
  "username": "alice_admin"
}'
```

### Successful Response (200)

```js
{
  "statusCode": "200",
  "statusMessage": "Document created successfully",
  "data": {
    "Id": "generatedUserId",
    "firstName": "Alice",
    "lastName": "Admin",
    "username": "alice_admin",
    "email": "alice.admin@example.com",
    "phoneNumber": "9990000100",
    "roleId": "roleIdForAdmin",
    "stateId": "stateId123",
    "districtId": "districtId123",
    "blockId": "blockId123",
    "isActive": true,
    "createdAt": "2026-03-10T10:00:00.000Z",
    "updatedAt": "2026-03-10T10:00:00.000Z"
  }
}
```

### Validation Errors (400)

```js
{
  "statusCode": "400",
  "statusMessage": "Validation Error",
  "error": [
    {
      "path": ["password"],
      "message": "String must contain at least 8 character(s)"
    }
  ]
}
```

---

## 2. Update User – `PUT /user/:id`

Updates an existing user. All fields are required in the payload except `password`, which is optional. If `password` is provided, it must be at least 8 characters and will be re-hashed.

### Request

```sh
curl --location 'http://localhost:3000/api/v1/user/USER_ID_HERE' \
--header 'Content-Type: application/json' \
--header 'Authorization: Bearer <JWT_TOKEN>' \
--data-raw '{
  "firstName": "Alice",
  "lastName": "Admin Updated",
  "email": "alice.admin@example.com",
  "phoneNumber": "9990000100",
  "password": "Password@123",          // optional; omit if not changing
  "roleId": "roleIdForAdmin",
  "stateId": "stateId123",
  "districtId": "districtId123",
  "blockId": "blockId123",
  "username": "alice_admin"
}'
```

### Successful Response (200)

```js
{
  "statusCode": "200",
  "statusMessage": "Document updated successfully",
  "data": {
    "Id": "USER_ID_HERE",
    "firstName": "Alice",
    "lastName": "Admin Updated",
    "username": "alice_admin",
    "email": "alice.admin@example.com",
    "phoneNumber": "9990000100",
    "roleId": "roleIdForAdmin",
    "stateId": "stateId123",
    "districtId": "districtId123",
    "blockId": "blockId123",
    "isActive": true,
    "createdAt": "2026-03-10T10:00:00.000Z",
    "updatedAt": "2026-03-10T10:05:00.000Z"
  }
}
```

---

## 3. Change User Active Status – `POST /user/changeActiveStatus`

Toggles the `isActive` flag for a user.

### Request

```sh
curl --location 'http://localhost:3000/api/v1/user/changeActiveStatus' \
--header 'Content-Type: application/json' \
--header 'Authorization: Bearer <JWT_TOKEN>' \
--data-raw '{
  "userId": "USER_ID_HERE",
  "isActive": true
}'
```

### Successful Response (200)

```js
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": {
    "isActive": true
  }
}
```

---

## 4. Get User by ID – `GET /user/:id`

Fetches a single user by ID, joining role, state, district, and block. The password is never returned.

### Request

```sh
curl --location 'http://localhost:3000/api/v1/user/USER_ID_HERE' \
--header 'Authorization: Bearer <JWT_TOKEN>'
```

### Successful Response (200)

```js
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": {
    "Id": "USER_ID_HERE",
    "firstName": "Alice",
    "lastName": "Admin",
    "username": "alice_admin",
    "email": "alice.admin@example.com",
    "phoneNumber": "9990000100",
    "isActive": true,
    "roleId": "roleIdForAdmin",
    "stateId": "stateId123",
    "districtId": "districtId123",
    "blockId": "blockId123",
    "role": {
      "Id": "roleIdForAdmin",
      "name": "Admin",
      "label": "Admin"
    },
    "state": {
      "Id": "stateId123",
      "name": "Some State"
    },
    "district": {
      "Id": "districtId123",
      "name": "Some District"
    },
    "block": {
      "Id": "blockId123",
      "name": "Some Block"
    },
    "createdAt": "2026-03-10T10:00:00.000Z",
    "updatedAt": "2026-03-10T10:00:00.000Z"
  }
}
```

---

## 5. Get User Counts by Role – `GET /user/countsByRole`

Returns the number of users for each role.

### Request

```sh
curl --location 'http://localhost:3000/api/v1/user/countsByRole' \
--header 'Authorization: Bearer <JWT_TOKEN>'
```

### Successful Response (200)

```js
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": [
    { "roleId": "roleIdForAdmin", "roleName": "Admin",    "count": 3 },
    { "roleId": "roleIdForIA",    "roleName": "IA",       "count": 5 },
    { "roleId": "roleIdForState", "roleName": "State",    "count": 10 },
    { "roleId": "roleIdForDistrict", "roleName": "District", "count": 8 },
    { "roleId": "roleIdForMinistry", "roleName": "Ministry", "count": 2 }
  ]
}
```

---

## 6. Get All Users (Paginated) – `GET /user/getAllUsers`

Returns a paginated list of users with optional filters.

### Query Parameters

- **`page`**: Page number (default `1`)
- **`size`**: Page size (default `10`)
- **`search`**: Optional. Matches `name` / `firstName` / `lastName`, and decrypted `username` / `email` / `phoneNumber` (partial, case-insensitive)
- **`roleId`**: Optional role filter
- **`stateId`**: Optional state filter
- **`districtId`**: Optional district filter
- **`isActive`**: Optional `true` / `false`
- **`officer`**: Optional officer-assignment list mode

### Request

```sh
curl --location 'http://localhost:3000/api/v1/pms/user/getAllUsers?page=1&size=10&search=dpo.aurangabad&stateId=<STATE_ID>&districtId=<DISTRICT_ID>' \
--header 'Authorization: Bearer <JWT_TOKEN>'
```

```sh
# Search by phone / username / email (works with encrypted fields)
curl --location 'http://localhost:3000/api/v1/pms/user/getAllUsers?search=9876543210' \
--header 'Authorization: Bearer <JWT_TOKEN>'
```

### Successful Response (200)

```js
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": {
    "data": [
      {
        "firstName": "Alice",
        "lastName": "Admin",
        "isActive": true,
        "roleName": "Admin",
        "email": "alice.admin@example.com",
        "state": "Some State",
        "district": "Some District",
        "block": "Some Block",
        "createdAt": "2026-03-10T10:00:00.000Z",
        "updatedAt": "2026-03-10T10:00:00.000Z"
      }
    ],
    "total": 1,
    "page": 1,
    "size": 10
  }
}
```

---

## 7. Update Profile Picture – `POST /user/updateProfile`

Uploads a profile picture for the currently authenticated user and updates `users.profilePath`.

### Request (multipart/form-data)

```sh
curl --location 'http://localhost:3000/api/v1/user/updateProfile' \
--header 'Authorization: Bearer <JWT_TOKEN>' \
--form 'file=@"/absolute/path/to/profile.jpg"'
```

### Successful Response (200)

```js
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": "Profile updated successfully"
}
```

---

## Summary

| Endpoint                         | Method | Description                                      |
|----------------------------------|--------|--------------------------------------------------|
| `/user`                          | POST   | Create a new user                                |
| `/user/:id`                      | PUT    | Update an existing user by ID                    |
| `/user/changeActiveStatus`       | POST   | Change a user`s `isActive` status                |
| `/user/:id`                      | GET    | Get a user by ID (with role/state/district/block) |
| `/user/countsByRole`             | GET    | Get user counts grouped by role                  |
| `/user/getAllUsers`              | GET    | Get paginated list of users with filters         |
| `/user/updateProfile`            | POST   | Upload/update current user profile picture       |

**Note:** On Windows PowerShell, `curl` may be aliased to `Invoke-WebRequest`. Use `curl.exe` or run the commands in Git Bash / WSL for the above syntax to work as-is.

