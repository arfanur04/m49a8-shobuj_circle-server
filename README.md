# 🌿 Shobuj Circle: Server

REST API for **Shobuj Circle**, a platform to create, join and track community service events.

- **Live API:** <https://m49a8-shobuj-circle-client.vercel.app>
- **Client repository:** <https://github.com/arfanur04/m49a8-shobuj_circle-client>

## ✨ Features

- Create, read, update and delete community events
- JWT verification using the client's BetterAuth public keys (JWKS)
- Owner-only update and delete
- Server-side validation, including future event dates (Asia/Dhaka)
- Upcoming events sorted by date, with `limit` support for the home page
- Join events, with duplicate joins blocked by a unique index
- Creator email is hidden from public responses

## 🛠️ Tech Stack

Node.js, Express 5, MongoDB, jose, CORS, dotenv

## 📡 API Endpoints

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| GET | `/` | No | Health check |
| GET | `/api/events` | No | Upcoming events (`?limit=6`) |
| GET | `/api/events/:id` | No | Event details and participant count |
| GET | `/api/events/mine` | JWT | Events you created |
| GET | `/api/events/joined` | JWT | Events you joined, sorted by date |
| GET | `/api/events/:id/membership` | JWT | Whether you joined or created it |
| POST | `/api/events` | JWT | Create an event |
| POST | `/api/events/:id/join` | JWT | Join an event |
| PUT | `/api/events/:id` | JWT (owner) | Update an event |
| DELETE | `/api/events/:id` | JWT (owner) | Delete an event and its joins |

Protected requests need the header `Authorization: Bearer <token>`.

### Event body

```json
{
  "title": "Winter Clothes Distribution",
  "description": "Help us hand out warm clothes to families in need.",
  "eventType": "Donation",
  "thumbnail": "https://example.com/image.jpg",
  "location": "Mirpur 10, Dhaka",
  "eventDate": "2027-01-15"
}
```

Event types: `Cleanup`, `Plantation`, `Donation`, `Health Camp`, `Education`, `Awareness`. The date must be in the future.

## 🚀 Run Locally

**Requirements:** Node.js 20.19 or later and a MongoDB database.

```bash
git clone https://github.com/arfanur04/m49a8-shobuj_circle-server.git
cd m49a8-shobuj_circle-server
npm install
```

Create a `.env` file:

```env
PORT=5000
MONGODB_URI=your_mongodb_connection_string
DB_NAME=shobuj_circle
CLIENT_URL=http://localhost:3000
```

Start the server:

```bash
node index.js          # normal
npx nodemon index.js   # auto-restart during development
```

The [client](https://github.com/arfanur04/m49a8-shobuj_circle-client) must be reachable at `CLIENT_URL`, because tokens are verified with its public keys.

## ☁️ Deployment

Add the environment variables to your host and set `CLIENT_URL` to the live client URL. Allow your host to connect in MongoDB network access.
