import "dotenv/config";
import cors from "cors";
import express from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { MongoClient, ObjectId } from "mongodb";

// ---------- Configuration (secrets come from .env) ----------
for (const name of ["MONGODB_URI", "CLIENT_URL"]) {
	if (!process.env[name])
		throw new Error(`Missing environment variable: ${name}`);
}
const PORT = Number(process.env.PORT) || 5000;
const DB_NAME = process.env.DB_NAME || "shobuj_circle";
const CLIENT_URL = process.env.CLIENT_URL.replace(/\/$/, "");

// ---------- Database ----------
const client = new MongoClient(process.env.MONGODB_URI);
const db = client.db(DB_NAME);
const events = db.collection("events");
const joins = db.collection("joins");

// ---------- Helpers ----------
const EVENT_TYPES = [
	"Cleanup",
	"Plantation",
	"Donation",
	"Health Camp",
	"Education",
	"Awareness",
];

// Today's date in Bangladesh as YYYY-MM-DD
const today = () =>
	new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(
		new Date(),
	);

const parseId = (value) =>
	/^[a-f\d]{24}$/i.test(value) ? new ObjectId(value) : null;

// Public responses never expose the creator's email
const toPublic = ({ creatorEmail, ...event }) => event;

function isRealDate(value) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const date = new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function isHttpUrl(value) {
	try {
		return ["http:", "https:"].includes(new URL(value).protocol);
	} catch {
		return false;
	}
}

// currentDate lets an update keep its existing date unchanged
function validateEvent(body, currentDate) {
	const text = (key) =>
		typeof body?.[key] === "string" ? body[key].trim() : "";
	const data = {
		title: text("title"),
		description: text("description"),
		eventType: text("eventType"),
		thumbnail: text("thumbnail"),
		location: text("location"),
		eventDate: text("eventDate"),
	};
	if (data.title.length < 5 || data.title.length > 100)
		return { error: "Title must be 5 to 100 characters." };
	if (data.description.length < 20 || data.description.length > 2000)
		return { error: "Description must be 20 to 2000 characters." };
	if (!EVENT_TYPES.includes(data.eventType))
		return { error: "Choose a valid event type." };
	if (!isHttpUrl(data.thumbnail))
		return { error: "Thumbnail must be a valid image URL." };
	if (data.location.length < 3 || data.location.length > 150)
		return { error: "Location must be 3 to 150 characters." };
	if (!isRealDate(data.eventDate))
		return { error: "Choose a valid event date." };
	if (data.eventDate !== currentDate && data.eventDate <= today())
		return { error: "Event date must be in the future." };
	return { data };
}

// ---------- JWT middleware ----------
const jwks = createRemoteJWKSet(new URL(`${CLIENT_URL}/api/auth/jwks`));

async function requireAuth(req, res, next) {
	const [scheme, token] = (req.headers.authorization || "").split(" ");
	if (scheme !== "Bearer" || !token) {
		return res.status(401).json({ message: "Please log in to continue." });
	}
	try {
		const { payload } = await jwtVerify(token, jwks, {
			issuer: CLIENT_URL,
			audience: CLIENT_URL,
		});
		if (typeof payload.email !== "string")
			throw new Error("Token has no email");
		req.user = {
			email: payload.email,
			name: payload.name || "Volunteer",
			image: payload.image || "",
		};
	} catch {
		return res
			.status(401)
			.json({ message: "Your session has expired. Please log in again." });
	}
	next();
}

// Loads the event named in the URL, or responds with 404
async function loadEvent(req, res, next) {
	const _id = parseId(req.params.id);
	req.event = _id && (await events.findOne({ _id }));
	if (!req.event) return res.status(404).json({ message: "Event not found." });
	next();
}

// ---------- App ----------
const app = express();
app.use(cors({ origin: CLIENT_URL }));
app.use(express.json({ limit: "50kb" }));

app.get("/", (req, res) => {
	res.json({ status: "ok", service: "Shobuj Circle API" });
});

// ---------- Routes ----------
// Public: upcoming events by default, ?limit=6, ?past=true for past events
app.get("/api/events", async (req, res) => {
	const limit = Math.min(
		Math.max(Math.trunc(Number(req.query.limit)) || 0, 0),
		100,
	);
	const past = req.query.past === "true";

	const list = await events
		.find({ eventDate: past ? { $lt: today() } : { $gte: today() } })
		.sort({ eventDate: past ? -1 : 1, createdAt: -1 })
		.limit(limit) // 0 means no limit
		.toArray();

	res.json(list.map(toPublic));
});

// Private: events created by the logged-in user
app.get("/api/events/mine", requireAuth, async (req, res) => {
	res.json(
		await events
			.find({ creatorEmail: req.user.email })
			.sort({ eventDate: 1 })
			.toArray(),
	);
});

// Private: events joined by the logged-in user, sorted by event date
app.get("/api/events/joined", requireAuth, async (req, res) => {
	const list = await joins
		.aggregate([
			{ $match: { userEmail: req.user.email } },
			{
				$lookup: {
					from: "events",
					localField: "eventId",
					foreignField: "_id",
					as: "event",
				},
			},
			{ $unwind: "$event" },
			{ $replaceRoot: { newRoot: "$event" } },
			{ $sort: { eventDate: 1 } },
		])
		.toArray();
	res.json(list.map(toPublic));
});

// Public: event details
app.get("/api/events/:id", loadEvent, async (req, res) => {
	const participants = await joins.countDocuments({ eventId: req.event._id });
	res.json({ ...toPublic(req.event), participants });
});

// Private: has this user joined, or created, the event?
app.get(
	"/api/events/:id/membership",
	requireAuth,
	loadEvent,
	async (req, res) => {
		const joined = await joins.findOne({
			eventId: req.event._id,
			userEmail: req.user.email,
		});
		res.json({
			joined: Boolean(joined),
			isCreator: req.event.creatorEmail === req.user.email,
		});
	},
);

// Private: create an event
app.post("/api/events", requireAuth, async (req, res) => {
	const { data, error } = validateEvent(req.body);
	if (error) return res.status(400).json({ message: error });
	const now = new Date();
	const { insertedId } = await events.insertOne({
		...data,
		creatorEmail: req.user.email, // taken from the verified token, never from the body
		creatorName: req.user.name,
		createdAt: now,
		updatedAt: now,
	});
	res.status(201).json({ _id: insertedId });
});

// Private: join an event
app.post("/api/events/:id/join", requireAuth, loadEvent, async (req, res) => {
	if (req.event.eventDate < today()) {
		return res
			.status(400)
			.json({ message: "This event has already taken place." });
	}
	try {
		await joins.insertOne({
			eventId: req.event._id,
			userEmail: req.user.email,
			userName: req.user.name,
			userImage: req.user.image,
			joinedAt: new Date(),
		});
	} catch (error) {
		if (error.code === 11000)
			return res
				.status(409)
				.json({ message: "You have already joined this event." });
		throw error;
	}
	res.status(201).json({ message: "Joined." });
});

// Private: update own event
app.put("/api/events/:id", requireAuth, loadEvent, async (req, res) => {
	if (req.event.creatorEmail !== req.user.email) {
		return res
			.status(403)
			.json({ message: "You can only update your own events." });
	}
	const { data, error } = validateEvent(req.body, req.event.eventDate);
	if (error) return res.status(400).json({ message: error });
	await events.updateOne(
		{ _id: req.event._id },
		{ $set: { ...data, updatedAt: new Date() } },
	);
	res.json({ message: "Updated." });
});

// Private: delete own event
app.delete("/api/events/:id", requireAuth, loadEvent, async (req, res) => {
	if (req.event.creatorEmail !== req.user.email) {
		return res
			.status(403)
			.json({ message: "You can only delete your own events." });
	}
	await events.deleteOne({ _id: req.event._id });
	await joins.deleteMany({ eventId: req.event._id });
	res.json({ message: "Deleted." });
});

// ---------- Errors ----------
app.use((req, res) => {
	res.status(404).json({ message: "Route not found." });
});

app.use((error, req, res, next) => {
	console.error(error);
	const status = error.status || 500;
	res.status(status).json({
		message:
			status < 500 ? "Invalid request." : "Something went wrong on our side.",
	});
});

// ---------- Start ----------
await client.connect();
await events.createIndex({ eventDate: 1 });
await events.createIndex({ creatorEmail: 1 });
await joins.createIndex({ eventId: 1, userEmail: 1 }, { unique: true });
app.listen(PORT, () => console.log(`API running on port ${PORT}`));

export default app;
