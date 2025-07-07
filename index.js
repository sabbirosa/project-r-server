const express = require("express");
const dotenv = require("dotenv");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");

dotenv.config();

const { PORT, MONGODB_URI, JWT_SECRET } = process.env;

const client = new MongoClient(MONGODB_URI, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// JWT Authentication Middleware
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ message: 'Access token required' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ message: 'Invalid or expired token' });
    }
    req.user = user;
    next();
  });
};

// Database connection
let db;
let usersCollection;

async function connectToDatabase() {
  try {
    await client.connect();
    db = client.db("project-r");
    usersCollection = db.collection("users");
    
    console.log("Successfully connected to MongoDB!");
  } catch (error) {
    console.error("Failed to connect to MongoDB:", error);
    process.exit(1);
  }
}

// Initialize database connection
connectToDatabase();

// Authentication Routes

// User Registration
app.post("/auth/register", async (req, res) => {
  try {
    const { email, password, name, avatar, bloodGroup, district, upazila } = req.body;

    // Validate required fields
    if (!email || !password || !name || !bloodGroup || !district || !upazila) {
      return res.status(400).json({ 
        message: "All required fields must be provided" 
      });
    }

    // Check if user already exists
    const existingUser = await usersCollection.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ 
        message: "User with this email already exists" 
      });
    }

    // Hash password
    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(password, saltRounds);

    // Create new user
    const newUser = {
      email,
      password: hashedPassword,
      name,
      avatar: avatar || "",
      bloodGroup,
      district,
      upazila,
      role: "donor", // Default role
      status: "active", // Default status
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const result = await usersCollection.insertOne(newUser);

    // Generate JWT token
    const token = jwt.sign(
      { 
        userId: result.insertedId, 
        email, 
        role: newUser.role 
      },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    // Return user data (without password) and token
    const userResponse = {
      _id: result.insertedId,
      email,
      name,
      avatar: newUser.avatar,
      bloodGroup,
      district,
      upazila,
      role: newUser.role,
      status: newUser.status
    };

    res.status(201).json({
      message: "User registered successfully",
      user: userResponse,
      token
    });

  } catch (error) {
    console.error("Registration error:", error);
    res.status(500).json({ 
      message: "Internal server error during registration" 
    });
  }
});

// User Login
app.post("/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validate required fields
    if (!email || !password) {
      return res.status(400).json({ 
        message: "Email and password are required" 
      });
    }

    // Find user by email
    const user = await usersCollection.findOne({ email });
    if (!user) {
      return res.status(401).json({ 
        message: "Invalid email or password" 
      });
    }

    // Check if user is active
    if (user.status === "blocked") {
      return res.status(403).json({ 
        message: "Your account has been blocked. Please contact administrator." 
      });
    }

    // Verify password
    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({ 
        message: "Invalid email or password" 
      });
    }

    // Generate JWT token
    const token = jwt.sign(
      { 
        userId: user._id, 
        email: user.email, 
        role: user.role 
      },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    // Return user data (without password) and token
    const userResponse = {
      _id: user._id,
      email: user.email,
      name: user.name,
      avatar: user.avatar,
      bloodGroup: user.bloodGroup,
      district: user.district,
      upazila: user.upazila,
      role: user.role,
      status: user.status
    };

    res.json({
      message: "Login successful",
      user: userResponse,
      token
    });

  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ 
      message: "Internal server error during login" 
    });
  }
});

// Get User Profile
app.get("/auth/profile", authenticateToken, async (req, res) => {
  try {
    const user = await usersCollection.findOne(
      { _id: new ObjectId(req.user.userId) },
      { projection: { password: 0 } } // Exclude password
    );

    if (!user) {
      return res.status(404).json({ 
        message: "User not found" 
      });
    }

    res.json({
      message: "Profile retrieved successfully",
      user
    });

  } catch (error) {
    console.error("Get profile error:", error);
    res.status(500).json({ 
      message: "Internal server error" 
    });
  }
});

// Update User Profile
app.put("/auth/profile", authenticateToken, async (req, res) => {
  try {
    const { name, avatar, bloodGroup, district, upazila } = req.body;
    
    const updateData = {
      updatedAt: new Date()
    };

    // Only update provided fields
    if (name) updateData.name = name;
    if (avatar) updateData.avatar = avatar;
    if (bloodGroup) updateData.bloodGroup = bloodGroup;
    if (district) updateData.district = district;
    if (upazila) updateData.upazila = upazila;

    const result = await usersCollection.updateOne(
      { _id: new ObjectId(req.user.userId) },
      { $set: updateData }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ 
        message: "User not found" 
      });
    }

    // Get updated user
    const updatedUser = await usersCollection.findOne(
      { _id: new ObjectId(req.user.userId) },
      { projection: { password: 0 } }
    );

    res.json({
      message: "Profile updated successfully",
      user: updatedUser
    });

  } catch (error) {
    console.error("Update profile error:", error);
    res.status(500).json({ 
      message: "Internal server error" 
    });
  }
});

// Protected route example
app.get("/auth/verify", authenticateToken, (req, res) => {
  res.json({
    message: "Token is valid",
    user: req.user
  });
});

// Basic route
app.get("/", (req, res) => {
  res.json({ 
    message: "Blood Donation App API is running!",
    version: "1.0.0"
  });
});

// Start server
const server = app.listen(PORT || 8000, () => {
  console.log(`Blood Donation App server is running on http://localhost:${PORT || 8000}`);
});

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('Shutting down gracefully...');
  await client.close();
  server.close(() => {
    console.log('Server closed.');
    process.exit(0);
  });
});
