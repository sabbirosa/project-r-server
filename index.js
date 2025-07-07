const express = require("express");
const dotenv = require("dotenv");
const cors = require("cors");
const { MongoClient, ServerApiVersion } = require("mongodb");
dotenv.config();

const { PORT, MONGODB_URI } = process.env;

const client = new MongoClient(MONGODB_URI, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

const app = express();

app.use(cors());
app.use(express.json());

async function run() {
  try {
    await client.connect();
    const db = client.db("project-r");
    console.log("Successfully connected to MongoDB!");
  } finally {
    // await client.close();
  }
}

run().catch(console.dir);

app.get("/", (req, res) => {
  res.send({ message: "Hello world!" });
});

app.listen(PORT || 8000, () => {
  console.log(`Project R server is running on http://localhost:${PORT}`);
});
