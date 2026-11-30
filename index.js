import express from "express";
import "dotenv/config";
import { MongoClient, ObjectId } from "mongodb";

const app = express();
const port = 8000;

const client = new MongoClient(process.env.MONGODB_URI);

export async function connectToMongoDB() {
	try {
		await client.connect();
		console.log("You successfully connected to MongoDB!");
		return client;
	} catch (err) {
		console.dir(err);
	}
}

const mongoClient = await connectToMongoDB();
const db = mongoClient.db("m49a8-server");
const productsCollection = db.collection("products");
const userCollection = db.collection("users");

app.get("/", (req, res) => {
	res.send("Hello World from PH..");
});

// post product
try {
	app.post("/product", async (req, res) => {
		const data = req.body;
		const result = await productsCollection.insertOne(data);
		res.send(result);
	});
} catch (error) {
	console.log("error: ", error);
	res.status(500).send("Internal Server Error");
}

// patch product by id
try {
	app.patch("/product/:id", async (req, res) => {
		const id = req.params.id;
		const data = req.body;
		const result = await productsCollection.updateOne(
			{ _id: new ObjectId(id) },
			{ $set: data },
		);
		res.send(result);
	});
} catch (error) {
	console.log("error: ", error);
	res.status(500).send("Internal Server Error");
}

// get all products
try {
	app.get("/products", async (req, res) => {
		const products = await productsCollection.find({}).toArray();
		res.send(products);
	});
} catch (error) {
	console.log("error: ", error);
	res.status(500).send("Internal Server Error");
}

// get product by id
try {
	app.get("/product/:id", async (req, res) => {
		const id = req.params.id;
		const product = await productsCollection.findOne({ _id: new ObjectId(id) });
		res.send(product);
	});
} catch (error) {
	console.log("error: ", error);
	res.status(500).send("Internal Server Error");
}

// delete product by id
try {
	app.delete("/product/:id", async (req, res) => {
		const id = req.params.id;
		const result = await productsCollection.deleteOne({
			_id: new ObjectId(id),
		});
		res.send(result);
	});
} catch (error) {
	console.log("error: ", error);
	res.status(500).send("Internal Server Error");
}

app.listen(port, () => {
	console.log(`Example app listening on port ${port}`);
});
