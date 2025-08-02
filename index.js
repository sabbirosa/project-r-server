const express = require("express");
const dotenv = require("dotenv");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const cookieParser = require("cookie-parser");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");

dotenv.config();

const { PORT, MONGODB_URI, JWT_SECRET, JWT_REFRESH_SECRET, STRIPE_SECRET_KEY, CLIENT_URL  } = process.env;

// Initialize Stripe
const stripe = require("stripe")(STRIPE_SECRET_KEY);

const client = new MongoClient(MONGODB_URI, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

const app = express();

// Middleware
app.use(cors({
  origin: CLIENT_URL || ["http://localhost:5173", "http://localhost:5174"],
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
}));
app.use(express.json());
app.use(cookieParser());

// JWT Token Generation Functions
const generateAccessToken = (user) => {
  return jwt.sign(
    {
      userId: user._id,
      email: user.email,
      role: user.role,
    },
    JWT_SECRET,
    { expiresIn: "15m" } // Short-lived access token
  );
};

const generateRefreshToken = (user) => {
  return jwt.sign(
    {
      userId: user._id,
      email: user.email,
      role: user.role,
      type: "refresh",
    },
    JWT_REFRESH_SECRET,
    { expiresIn: "7d" } // Long-lived refresh token
  );
};

// JWT Authentication Middleware
const authenticateToken = async (req, res, next) => {
  try {
    // Check for token in Authorization header first
    const authHeader = req.headers["authorization"];
    const token = authHeader && authHeader.split(" ")[1];

    // If no token in header, check cookies
    const cookieToken = req.cookies?.accessToken;

    const accessToken = token || cookieToken;

    if (!accessToken) {
      return res.status(401).json({ 
        message: "Access token required",
        code: "NO_TOKEN"
      });
    }

    jwt.verify(accessToken, JWT_SECRET, (err, user) => {
      if (err) {
        // Token is invalid or expired
        return res.status(401).json({ 
          message: "Invalid or expired token",
          code: "TOKEN_EXPIRED"
        });
      }
      req.user = user;
      next();
    });
  } catch (error) {
    console.error("Authentication error:", error);
    return res.status(500).json({ 
      message: "Authentication failed",
      code: "AUTH_ERROR"
    });
  }
};

// Refresh Token Middleware
const authenticateRefreshToken = async (req, res, next) => {
  try {
    const refreshToken = req.cookies?.refreshToken;

    if (!refreshToken) {
      return res.status(401).json({ 
        message: "Refresh token required",
        code: "NO_REFRESH_TOKEN"
      });
    }

    jwt.verify(refreshToken, JWT_REFRESH_SECRET, (err, user) => {
      if (err) {
        return res.status(401).json({ 
          message: "Invalid or expired refresh token",
          code: "REFRESH_TOKEN_EXPIRED"
        });
      }
      req.user = user;
      next();
    });
  } catch (error) {
    console.error("Refresh token authentication error:", error);
    return res.status(500).json({ 
      message: "Refresh authentication failed",
      code: "REFRESH_AUTH_ERROR"
    });
  }
};

// Set secure cookies
const setAuthCookies = (res, accessToken, refreshToken) => {
  const isProduction = process.env.NODE_ENV === "production";
  
  // Set access token cookie (short-lived)
  res.cookie("accessToken", accessToken, {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "strict" : "lax",
    maxAge: 15 * 60 * 1000, // 15 minutes
    path: "/",
  });

  // Set refresh token cookie (long-lived)
  res.cookie("refreshToken", refreshToken, {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "strict" : "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    path: "/",
  });
};

// Clear auth cookies
const clearAuthCookies = (res) => {
  res.clearCookie("accessToken", { path: "/" });
  res.clearCookie("refreshToken", { path: "/" });
};

// Database connection
let db;
let usersCollection;
let refreshTokensCollection;

async function connectToDatabase() {
  try {
    await client.connect();
    db = client.db("project-r");
    usersCollection = db.collection("users");
    refreshTokensCollection = db.collection("refreshTokens");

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
    const { email, password, name, avatar, bloodGroup, district, upazila } =
      req.body;

    // Validate required fields
    if (!email || !password || !name || !bloodGroup || !district || !upazila) {
      return res.status(400).json({
        message: "All required fields must be provided",
      });
    }

    // Check if user already exists
    const existingUser = await usersCollection.findOne({ email });
    if (existingUser) {
      return res.status(400).json({
        message: "User with this email already exists",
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
      updatedAt: new Date(),
    };

    const result = await usersCollection.insertOne(newUser);

    // Generate tokens
    const accessToken = generateAccessToken(newUser);
    const refreshToken = generateRefreshToken(newUser);

    // Store refresh token in database
    await refreshTokensCollection.insertOne({
      userId: result.insertedId,
      refreshToken,
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
    });

    // Set secure cookies
    setAuthCookies(res, accessToken, refreshToken);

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
      status: newUser.status,
    };

    res.status(201).json({
      message: "User registered successfully",
      user: userResponse,
      token: accessToken, // For backward compatibility
    });
  } catch (error) {
    console.error("Registration error:", error);
    res.status(500).json({
      message: "Internal server error during registration",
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
        message: "Email and password are required",
      });
    }

    // Find user by email
    const user = await usersCollection.findOne({ email });
    if (!user) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    // Check if user is active
    if (user.status === "blocked") {
      return res.status(403).json({
        message: "Your account has been blocked. Please contact administrator.",
      });
    }

    // Verify password
    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    // Generate tokens
    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);

    // Store refresh token in database
    await refreshTokensCollection.insertOne({
      userId: user._id,
      refreshToken,
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
    });

    // Set secure cookies
    setAuthCookies(res, accessToken, refreshToken);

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
      status: user.status,
    };

    res.json({
      message: "Login successful",
      user: userResponse,
      token: accessToken, // For backward compatibility
    });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({
      message: "Internal server error during login",
    });
  }
});

// Refresh Token
app.post("/auth/refresh", authenticateRefreshToken, async (req, res) => {
  try {
    const refreshToken = req.cookies?.refreshToken;

    // Verify refresh token exists in database
    const storedToken = await refreshTokensCollection.findOne({
      userId: new ObjectId(req.user.userId),
      refreshToken,
    });

    if (!storedToken) {
      clearAuthCookies(res);
      return res.status(401).json({
        message: "Invalid refresh token",
        code: "INVALID_REFRESH_TOKEN"
      });
    }

    // Check if refresh token is expired
    if (new Date() > storedToken.expiresAt) {
      await refreshTokensCollection.deleteOne({ _id: storedToken._id });
      clearAuthCookies(res);
      return res.status(401).json({
        message: "Refresh token expired",
        code: "REFRESH_TOKEN_EXPIRED"
      });
    }

    // Get current user data
    const user = await usersCollection.findOne(
      { _id: new ObjectId(req.user.userId) },
      { projection: { password: 0 } }
    );

    if (!user) {
      clearAuthCookies(res);
      return res.status(401).json({
        message: "User not found",
        code: "USER_NOT_FOUND"
      });
    }

    // Check if user is still active
    if (user.status === "blocked") {
      await refreshTokensCollection.deleteOne({ _id: storedToken._id });
      clearAuthCookies(res);
      return res.status(403).json({
        message: "Your account has been blocked. Please contact administrator.",
        code: "ACCOUNT_BLOCKED"
      });
    }

    // Generate new tokens
    const newAccessToken = generateAccessToken(user);
    const newRefreshToken = generateRefreshToken(user);

    // Update refresh token in database
    await refreshTokensCollection.updateOne(
      { _id: storedToken._id },
      {
        $set: {
          refreshToken: newRefreshToken,
          updatedAt: new Date(),
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
        },
      }
    );

    // Set new secure cookies
    setAuthCookies(res, newAccessToken, newRefreshToken);

    res.json({
      message: "Token refreshed successfully",
      user,
      token: newAccessToken, // For backward compatibility
    });
  } catch (error) {
    console.error("Token refresh error:", error);
    res.status(500).json({
      message: "Internal server error during token refresh",
    });
  }
});

// Logout
app.post("/auth/logout", authenticateToken, async (req, res) => {
  try {
    // Remove refresh token from database
    await refreshTokensCollection.deleteMany({
      userId: new ObjectId(req.user.userId),
    });

    // Clear cookies
    clearAuthCookies(res);

    res.json({
      message: "Logged out successfully",
    });
  } catch (error) {
    console.error("Logout error:", error);
    res.status(500).json({
      message: "Internal server error during logout",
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
        message: "User not found",
      });
    }

    res.json({
      message: "Profile retrieved successfully",
      user,
    });
  } catch (error) {
    console.error("Get profile error:", error);
    res.status(500).json({
      message: "Internal server error",
    });
  }
});

// Update User Profile
app.put("/auth/profile", authenticateToken, async (req, res) => {
  try {
    const { name, avatar, bloodGroup, district, upazila } = req.body;

    const updateData = {
      updatedAt: new Date(),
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
        message: "User not found",
      });
    }

    // Get updated user
    const updatedUser = await usersCollection.findOne(
      { _id: new ObjectId(req.user.userId) },
      { projection: { password: 0 } }
    );

    res.json({
      message: "Profile updated successfully",
      user: updatedUser,
    });
  } catch (error) {
    console.error("Update profile error:", error);
    res.status(500).json({
      message: "Internal server error",
    });
  }
});

// Verify token endpoint
app.get("/auth/verify", authenticateToken, (req, res) => {
  res.json({
    message: "Token is valid",
    user: req.user,
  });
});

// Basic route
app.get("/", (req, res) => {
  res.json({
    message: "Project R App API is running!",
  });
});

// Database Collections
let donationsCollection;
let blogsCollection;
let fundingCollection;
let contactCollection;

// Initialize additional collections
async function initializeCollections() {
  try {
    donationsCollection = db.collection("donations");
    blogsCollection = db.collection("blogs");
    fundingCollection = db.collection("funding");
    contactCollection = db.collection("contacts");

    console.log("Database collections initialized successfully!");
  } catch (error) {
    console.error("Failed to initialize collections:", error);
    throw error;
  }
}

// Call after database connection
connectToDatabase()
  .then(async () => {
    await initializeCollections();

    // Start server only after database and collections are initialized
    const server = app.listen(PORT || 8000, () => {
      console.log(
        `Blood Donation App server is running on http://localhost:${PORT || 8000}`
      );
    });

    // Graceful shutdown
    process.on("SIGINT", async () => {
      console.log("Shutting down gracefully...");
      await client.close();
      server.close(() => {
        console.log("Server closed.");
        process.exit(0);
      });
    });
  })
  .catch((error) => {
    console.error("Failed to initialize server:", error);
    process.exit(1);
  });

// Authorization middleware for admin-only routes
const verifyAdmin = (req, res, next) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }
  next();
};

// Legacy alias for backward compatibility
const requireAdmin = verifyAdmin;

// Authorization middleware for volunteer-only routes
const verifyVolunteer = (req, res, next) => {
  if (req.user.role !== "volunteer") {
    return res.status(403).json({ message: "Volunteer access required" });
  }
  next();
};

// Authorization middleware for admin or volunteer
const requireAdminOrVolunteer = (req, res, next) => {
  if (req.user.role !== "admin" && req.user.role !== "volunteer") {
    return res
      .status(403)
      .json({ message: "Admin or volunteer access required" });
  }
  next();
};

// Middleware to check if user is active (not blocked)
const requireActiveUser = async (req, res, next) => {
  try {
    const user = await usersCollection.findOne({
      _id: new ObjectId(req.user.userId),
    });
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    if (user.status === "blocked") {
      return res
        .status(403)
        .json({
          message:
            "Your account has been blocked. Please contact administrator.",
        });
    }
    req.userDoc = user; // Attach user document to request for future use
    next();
  } catch (error) {
    console.error("Active user check error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

// Middleware to check donation ownership (user owns the donation or is admin)
const requireDonationOwnership = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid request ID" });
    }

    const existingRequest = await donationsCollection.findOne({
      _id: new ObjectId(id),
    });
    if (!existingRequest) {
      return res.status(404).json({ message: "Donation request not found" });
    }

    // Admin can access any donation, users can only access their own
    if (
      req.user.role !== "admin" &&
      existingRequest.requesterId.toString() !== req.user.userId
    ) {
      return res
        .status(403)
        .json({ message: "You can only access your own requests" });
    }

    req.donationRequest = existingRequest; // Attach donation to request for future use
    next();
  } catch (error) {
    console.error("Donation ownership check error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

// Middleware to check donation access for status updates (admin, volunteer, or owner)
const requireDonationAccess = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid request ID" });
    }

    const existingRequest = await donationsCollection.findOne({
      _id: new ObjectId(id),
    });
    if (!existingRequest) {
      return res.status(404).json({ message: "Donation request not found" });
    }

    // Admin, volunteer, or owner can access
    if (
      req.user.role !== "admin" &&
      req.user.role !== "volunteer" &&
      existingRequest.requesterId.toString() !== req.user.userId
    ) {
      return res
        .status(403)
        .json({ message: "Insufficient permissions to access this request" });
    }

    req.donationRequest = existingRequest; // Attach donation to request for future use
    next();
  } catch (error) {
    console.error("Donation access check error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

// Middleware to prevent volunteers from editing donation details (they can only update status)
const preventVolunteerEditing = (req, res, next) => {
  if (req.user.role === "volunteer") {
    return res
      .status(403)
      .json({
        message: "Volunteers can only update donation status, not details",
      });
  }
  next();
};

// ===== DONATION REQUEST ROUTES =====

// Get all donation requests (with pagination and filtering)
app.get(
  "/donations",
  authenticateToken,
  requireAdminOrVolunteer,
  async (req, res) => {
    try {
      const { page = 1, limit = 10, status } = req.query;
      const pageNum = parseInt(page);
      const limitNum = parseInt(limit);
      const skip = (pageNum - 1) * limitNum;

      let query = {};
      if (status) {
        query.donationStatus = status;
      }

      const total = await donationsCollection.countDocuments(query);
      const requests = await donationsCollection
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .toArray();

      res.json({
        requests,
        total,
        page: pageNum,
        totalPages: Math.ceil(total / limitNum),
      });
    } catch (error) {
      console.error("Get donations error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// Get my donation requests (for logged-in user)
app.get("/donations/my-requests", authenticateToken, async (req, res) => {
  try {
    const { page = 1, limit = 10, status } = req.query;
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = (pageNum - 1) * limitNum;

    let query = { requesterId: new ObjectId(req.user.userId) };
    if (status) {
      query.donationStatus = status;
    }

    const total = await donationsCollection.countDocuments(query);
    const requests = await donationsCollection
      .find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .toArray();

    res.json({
      requests,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum),
    });
  } catch (error) {
    console.error("Get my donations error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

// Get recent donation requests (for dashboard)
app.get("/donations/recent", authenticateToken, async (req, res) => {
  try {
    const { limit = 3 } = req.query;
    const limitNum = parseInt(limit);

    const requests = await donationsCollection
      .find({ requesterId: new ObjectId(req.user.userId) })
      .sort({ createdAt: -1 })
      .limit(limitNum)
      .toArray();

    res.json(requests);
  } catch (error) {
    console.error("Get recent donations error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

// Get single donation request by ID
app.get(
  "/donations/:id",
  authenticateToken,
  requireDonationAccess,
  async (req, res) => {
    try {
      const { id } = req.params;

      if (!ObjectId.isValid(id)) {
        return res.status(400).json({ message: "Invalid request ID" });
      }

      // The donation request is available as req.donationRequest from middleware
      res.json({ request: req.donationRequest });
    } catch (error) {
      console.error("Get donation error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// Create new donation request
app.post(
  "/donations",
  authenticateToken,
  requireActiveUser,
  async (req, res) => {
    try {
      // User is already verified as active by requireActiveUser middleware
      const user = req.userDoc;

      const {
        requesterName,
        requesterEmail,
        recipientName,
        recipientDistrict,
        recipientUpazila,
        hospitalName,
        fullAddress,
        bloodGroup,
        donationDate,
        donationTime,
        requestMessage,
      } = req.body;

      // Validate required fields
      if (
        !recipientName ||
        !recipientDistrict ||
        !recipientUpazila ||
        !hospitalName ||
        !fullAddress ||
        !bloodGroup ||
        !donationDate ||
        !donationTime ||
        !requestMessage
      ) {
        return res
          .status(400)
          .json({ message: "All required fields must be provided" });
      }

      const newRequest = {
        requesterId: new ObjectId(req.user.userId),
        requesterName: requesterName || user.name,
        requesterEmail: requesterEmail || user.email,
        recipientName,
        recipientDistrict,
        recipientUpazila,
        hospitalName,
        fullAddress,
        bloodGroup,
        donationDate: new Date(donationDate),
        donationTime,
        requestMessage,
        donationStatus: "pending",
        donorInfo: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const result = await donationsCollection.insertOne(newRequest);

      res.status(201).json({
        message: "Donation request created successfully",
        request: { ...newRequest, _id: result.insertedId },
      });
    } catch (error) {
      console.error("Create donation error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// Update donation request
app.put(
  "/donations/:id",
  authenticateToken,
  requireDonationOwnership,
  async (req, res) => {
    try {
      const { id } = req.params;

      if (!ObjectId.isValid(id)) {
        return res.status(400).json({ message: "Invalid request ID" });
      }

      const {
        recipientName,
        recipientDistrict,
        recipientUpazila,
        hospitalName,
        fullAddress,
        bloodGroup,
        donationDate,
        donationTime,
        requestMessage,
      } = req.body;

      const updateData = {
        updatedAt: new Date(),
      };

      // Only update provided fields
      if (recipientName) updateData.recipientName = recipientName;
      if (recipientDistrict) updateData.recipientDistrict = recipientDistrict;
      if (recipientUpazila) updateData.recipientUpazila = recipientUpazila;
      if (hospitalName) updateData.hospitalName = hospitalName;
      if (fullAddress) updateData.fullAddress = fullAddress;
      if (bloodGroup) updateData.bloodGroup = bloodGroup;
      if (donationDate) updateData.donationDate = new Date(donationDate);
      if (donationTime) updateData.donationTime = donationTime;
      if (requestMessage) updateData.requestMessage = requestMessage;

      await donationsCollection.updateOne(
        { _id: new ObjectId(id) },
        { $set: updateData }
      );

      // Get updated request
      const updatedRequest = await donationsCollection.findOne({
        _id: new ObjectId(id),
      });

      res.json({
        message: "Donation request updated successfully",
        request: updatedRequest,
      });
    } catch (error) {
      console.error("Update donation error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// Update donation status
app.patch(
  "/donations/:id/status",
  authenticateToken,
  requireDonationAccess,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { status } = req.body;

      if (!ObjectId.isValid(id)) {
        return res.status(400).json({ message: "Invalid request ID" });
      }

      if (!["pending", "inprogress", "done", "canceled"].includes(status)) {
        return res.status(400).json({ message: "Invalid status" });
      }

      // Authorization check is now handled by requireDonationAccess middleware
      // The donation request is available as req.donationRequest

      await donationsCollection.updateOne(
        { _id: new ObjectId(id) },
        {
          $set: {
            donationStatus: status,
            updatedAt: new Date(),
          },
        }
      );

      res.json({ message: "Status updated successfully" });
    } catch (error) {
      console.error("Update status error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// Confirm donation (when someone volunteers to donate)
app.post(
  "/donations/:id/confirm",
  authenticateToken,
  requireActiveUser,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { donorName, donorEmail } = req.body;

      if (!ObjectId.isValid(id)) {
        return res.status(400).json({ message: "Invalid request ID" });
      }

      const existingRequest = await donationsCollection.findOne({
        _id: new ObjectId(id),
      });
      if (!existingRequest) {
        return res.status(404).json({ message: "Donation request not found" });
      }

      if (existingRequest.donationStatus !== "pending") {
        return res
          .status(400)
          .json({ message: "Request is not available for confirmation" });
      }

      // Check if user is trying to donate to their own request
      if (existingRequest.requesterId.toString() === req.user.userId) {
        return res
          .status(400)
          .json({
            message: "You cannot donate to your own blood donation request",
          });
      }

      // Get donor info from already fetched user data
      const donor = req.userDoc;

      await donationsCollection.updateOne(
        { _id: new ObjectId(id) },
        {
          $set: {
            donationStatus: "inprogress",
            donorInfo: {
              donorId: new ObjectId(req.user.userId),
              name: donorName || donor.name,
              email: donorEmail || donor.email,
            },
            updatedAt: new Date(),
          },
        }
      );

      res.json({ message: "Donation confirmed successfully" });
    } catch (error) {
      console.error("Confirm donation error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// Delete donation request
app.delete(
  "/donations/:id",
  authenticateToken,
  requireDonationOwnership,
  async (req, res) => {
    try {
      const { id } = req.params;

      if (!ObjectId.isValid(id)) {
        return res.status(400).json({ message: "Invalid request ID" });
      }

      // Authorization check is now handled by requireDonationOwnership middleware
      // The donation request is available as req.donationRequest

      await donationsCollection.deleteOne({ _id: new ObjectId(id) });

      res.json({ message: "Donation request deleted successfully" });
    } catch (error) {
      console.error("Delete donation error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// Get donation statistics
app.get(
  "/donations/stats",
  authenticateToken,
  requireAdminOrVolunteer,
  async (req, res) => {
    try {
      console.log("I'm here")
      const totalRequests = await donationsCollection.countDocuments();
      const pendingRequests = await donationsCollection.countDocuments({
        donationStatus: "pending",
      });
      const completedRequests = await donationsCollection.countDocuments({
        donationStatus: "done",
      });
      const inProgressRequests = await donationsCollection.countDocuments({
        donationStatus: "inprogress",
      });

      console.log(totalRequests, pendingRequests, completedRequests, inProgressRequests);

      res.json({
        totalRequests,
        pendingRequests,
        completedRequests,
        inProgressRequests,
      });
    } catch (error) {
      console.error("Get stats error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// ===== ADMIN ROUTES =====

// Get all users (admin only)
app.get("/admin/users", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { page = 1, limit = 10, status } = req.query;
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = (pageNum - 1) * limitNum;

    let query = {};
    if (status) {
      query.status = status;
    }

    const total = await usersCollection.countDocuments(query);
    const users = await usersCollection
      .find(query, { projection: { password: 0 } })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .toArray();

    res.json({
      users,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum),
    });
  } catch (error) {
    console.error("Get users error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

// Update user status (admin only)
app.patch(
  "/admin/users/:id/status",
  authenticateToken,
  requireAdmin,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { status } = req.body;

      if (!ObjectId.isValid(id)) {
        return res.status(400).json({ message: "Invalid user ID" });
      }

      if (!["active", "blocked"].includes(status)) {
        return res.status(400).json({ message: "Invalid status" });
      }

      // Prevent users from blocking themselves
      if (id === req.user.userId && status === "blocked") {
        return res.status(400).json({ message: "You cannot block yourself" });
      }

      await usersCollection.updateOne(
        { _id: new ObjectId(id) },
        { $set: { status, updatedAt: new Date() } }
      );

      res.json({ message: "User status updated successfully" });
    } catch (error) {
      console.error("Update user status error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// Update user role (admin only)
app.patch(
  "/admin/users/:id/role",
  authenticateToken,
  requireAdmin,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { role } = req.body;

      if (!ObjectId.isValid(id)) {
        return res.status(400).json({ message: "Invalid user ID" });
      }

      if (!["donor", "volunteer", "admin"].includes(role)) {
        return res.status(400).json({ message: "Invalid role" });
      }

      // Prevent users from changing their own role
      if (id === req.user.userId) {
        return res
          .status(400)
          .json({ message: "You cannot change your own role" });
      }

      await usersCollection.updateOne(
        { _id: new ObjectId(id) },
        { $set: { role, updatedAt: new Date() } }
      );

      res.json({ message: "User role updated successfully" });
    } catch (error) {
      console.error("Update user role error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// Get dashboard stats (admin/volunteer)
app.get(
  "/admin/dashboard/stats",
  authenticateToken,
  requireAdminOrVolunteer,
  async (req, res) => {
    try {
      const totalUsers = await usersCollection.countDocuments({
        role: "donor",
        status: "active",
      });
      const totalRequests = await donationsCollection.countDocuments();

      // Get funding statistics (only completed payments)
      const fundingStats = await fundingCollection
        .aggregate([
          { $match: { paymentStatus: "completed" } },
          { $group: { _id: null, total: { $sum: "$amount" } } },
        ])
        .toArray();

      const fundingAmount = fundingStats.length > 0 ? fundingStats[0].total : 0;

      res.json({
        totalUsers,
        totalRequests,
        totalFunding: fundingAmount,
      });
    } catch (error) {
      console.error("Get dashboard stats error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// Get comprehensive dashboard analytics (admin/volunteer)
app.get(
  "/admin/dashboard/analytics",
  authenticateToken,
  requireAdminOrVolunteer,
  async (req, res) => {
    try {
      // User statistics
      const totalUsers = await usersCollection.countDocuments({
        role: "donor",
        status: "active",
      });
      const blockedUsers = await usersCollection.countDocuments({
        status: "blocked",
      });
      const adminUsers = await usersCollection.countDocuments({
        role: "admin",
      });
      const volunteerUsers = await usersCollection.countDocuments({
        role: "volunteer",
      });

      // Donation statistics with more details
      const donationStats = await donationsCollection
        .aggregate([
          {
            $group: {
              _id: null,
              totalRequests: { $sum: 1 },
              pendingRequests: {
                $sum: { $cond: [{ $eq: ["$donationStatus", "pending"] }, 1, 0] }
              },
              inProgressRequests: {
                $sum: { $cond: [{ $eq: ["$donationStatus", "inprogress"] }, 1, 0] }
              },
              completedRequests: {
                $sum: { $cond: [{ $eq: ["$donationStatus", "done"] }, 1, 0] }
              },
              canceledRequests: {
                $sum: { $cond: [{ $eq: ["$donationStatus", "canceled"] }, 1, 0] }
              }
            }
          }
        ])
        .toArray();

      const donations = donationStats.length > 0 ? donationStats[0] : {
        totalRequests: 0,
        pendingRequests: 0,
        inProgressRequests: 0,
        completedRequests: 0,
        canceledRequests: 0
      };

      // Funding statistics with more details
      const fundingStats = await fundingCollection
        .aggregate([
          { $match: { paymentStatus: "completed" } },
          {
            $group: {
              _id: null,
              totalAmount: { $sum: "$amount" },
              totalRecords: { $sum: 1 },
              averageAmount: { $avg: "$amount" },
            },
          },
        ])
        .toArray();

      const funding = fundingStats.length > 0 ? fundingStats[0] : {
        totalAmount: 0,
        totalRecords: 0,
        averageAmount: 0
      };

      // Recent activity (last 30 days)
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const recentActivity = await Promise.all([
        usersCollection.countDocuments({
          createdAt: { $gte: thirtyDaysAgo },
          role: "donor",
          status: "active",
        }),
        donationsCollection.countDocuments({
          createdAt: { $gte: thirtyDaysAgo },
        }),
        fundingCollection.aggregate([
          {
            $match: {
              createdAt: { $gte: thirtyDaysAgo },
              paymentStatus: "completed",
            },
          },
          {
            $group: {
              _id: null,
              amount: { $sum: "$amount" },
              count: { $sum: 1 },
            },
          },
        ]).toArray()
      ]);

      const [recentUsers, recentRequests, recentFundingArray] = recentActivity;
      const recentFunding = recentFundingArray.length > 0 ? recentFundingArray[0] : { amount: 0, count: 0 };

      res.json({
        users: {
          total: totalUsers,
          blocked: blockedUsers,
          admins: adminUsers,
          volunteers: volunteerUsers,
          recent: recentUsers,
        },
        donations: {
          ...donations,
          recent: recentRequests,
        },
        funding: {
          ...funding,
          recent: recentFunding,
        },
        summary: {
          totalUsers,
          totalRequests: donations.totalRequests,
          totalFunding: funding.totalAmount,
          successRate: donations.totalRequests > 0 
            ? Math.round((donations.completedRequests / donations.totalRequests) * 100) 
            : 0
        }
      });
    } catch (error) {
      console.error("Get dashboard analytics error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// ===== ANALYTICS ROUTES (ADMIN/VOLUNTEER) =====

// Get general analytics data
app.get(
  "/admin/analytics",
  authenticateToken,
  requireAdminOrVolunteer,
  async (req, res) => {
    try {
      const { timeframe = "monthly" } = req.query;

      // Get user statistics
      const totalUsers = await usersCollection.countDocuments({
        role: "donor",
        status: "active",
      });
      const blockedUsers = await usersCollection.countDocuments({
        status: "blocked",
      });
      const adminUsers = await usersCollection.countDocuments({
        role: "admin",
      });
      const volunteerUsers = await usersCollection.countDocuments({
        role: "volunteer",
      });

      // Get donation statistics
      const totalRequests = await donationsCollection.countDocuments();
      const pendingRequests = await donationsCollection.countDocuments({
        donationStatus: "pending",
      });
      const completedRequests = await donationsCollection.countDocuments({
        donationStatus: "done",
      });
      const inProgressRequests = await donationsCollection.countDocuments({
        donationStatus: "inprogress",
      });
      const canceledRequests = await donationsCollection.countDocuments({
        donationStatus: "canceled",
      });

      // Get funding statistics
      const fundingStats = await fundingCollection
        .aggregate([
          { $match: { paymentStatus: "completed" } },
          {
            $group: {
              _id: null,
              totalAmount: { $sum: "$amount" },
              totalRecords: { $sum: 1 },
              averageAmount: { $avg: "$amount" },
            },
          },
        ])
        .toArray();

      const funding =
        fundingStats.length > 0
          ? fundingStats[0]
          : {
              totalAmount: 0,
              totalRecords: 0,
              averageAmount: 0,
            };

      // Get recent activity (last 30 days)
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const recentUsers = await usersCollection.countDocuments({
        createdAt: { $gte: thirtyDaysAgo },
        role: "donor",
        status: "active",
      });

      const recentRequests = await donationsCollection.countDocuments({
        createdAt: { $gte: thirtyDaysAgo },
      });

      const recentFunding = await fundingCollection
        .aggregate([
          {
            $match: {
              createdAt: { $gte: thirtyDaysAgo },
              paymentStatus: "completed",
            },
          },
          {
            $group: {
              _id: null,
              amount: { $sum: "$amount" },
              count: { $sum: 1 },
            },
          },
        ])
        .toArray();

      res.json({
        users: {
          total: totalUsers,
          blocked: blockedUsers,
          admins: adminUsers,
          volunteers: volunteerUsers,
          recent: recentUsers,
        },
        donations: {
          total: totalRequests,
          pending: pendingRequests,
          completed: completedRequests,
          inProgress: inProgressRequests,
          canceled: canceledRequests,
          recent: recentRequests,
        },
        funding: {
          totalAmount: funding.totalAmount,
          totalRecords: funding.totalRecords,
          averageAmount: funding.averageAmount,
          recent:
            recentFunding.length > 0
              ? recentFunding[0]
              : { amount: 0, count: 0 },
        },
      });
    } catch (error) {
      console.error("Get analytics error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// Get blood group distribution
app.get(
  "/admin/analytics/blood-groups",
  authenticateToken,
  requireAdminOrVolunteer,
  async (req, res) => {
    try {
      // Get actual blood group distribution from users
      const bloodGroupStats = await usersCollection
        .aggregate([
          {
            $match: {
              role: "donor",
              status: "active",
              bloodGroup: { $exists: true, $ne: "" },
            },
          },
          {
            $group: {
              _id: "$bloodGroup",
              count: { $sum: 1 },
            },
          },
          {
            $sort: { count: -1 },
          },
        ])
        .toArray();

      // Calculate total users for percentage calculation
      const totalUsers = bloodGroupStats.reduce(
        (sum, group) => sum + group.count,
        0
      );

      // Format data with percentages and colors
      const bloodGroupColors = {
        "O+": "#ef4444",
        "A+": "#f97316",
        "B+": "#eab308",
        "AB+": "#22c55e",
        "O-": "#3b82f6",
        "A-": "#8b5cf6",
        "B-": "#ec4899",
        "AB-": "#06b6d4",
      };

      const formattedData = bloodGroupStats.map((group) => ({
        name: group._id,
        count: group.count,
        percentage:
          totalUsers > 0 ? Math.round((group.count / totalUsers) * 100) : 0,
        fill: bloodGroupColors[group._id] || "#6b7280",
      }));

      // Add missing blood groups with 0 count
      const allBloodGroups = ["O+", "A+", "B+", "AB+", "O-", "A-", "B-", "AB-"];
      const existingGroups = formattedData.map((g) => g.name);

      allBloodGroups.forEach((group) => {
        if (!existingGroups.includes(group)) {
          formattedData.push({
            name: group,
            count: 0,
            percentage: 0,
            fill: bloodGroupColors[group],
          });
        }
      });

      // Sort by typical blood group order
      const sortOrder = ["O+", "A+", "B+", "AB+", "O-", "A-", "B-", "AB-"];
      formattedData.sort(
        (a, b) => sortOrder.indexOf(a.name) - sortOrder.indexOf(b.name)
      );

      res.json({
        bloodGroups: formattedData,
        totalUsers,
        summary: {
          mostCommon: formattedData.length > 0 ? formattedData[0] : null,
          leastCommon:
            formattedData.filter((g) => g.count > 0).slice(-1)[0] || null,
        },
      });
    } catch (error) {
      console.error("Get blood group distribution error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// Get trend data over time
app.get(
  "/admin/analytics/trends",
  authenticateToken,
  requireAdminOrVolunteer,
  async (req, res) => {
    try {
      const { timeframe = "daily" } = req.query;

      let dateFormat, groupStage, periods;
      const currentDate = new Date();

      if (timeframe === "daily") {
        // Last 30 days
        dateFormat = "%Y-%m-%d";
        periods = 30;
        groupStage = {
          $group: {
            _id: { $dateToString: { format: dateFormat, date: "$createdAt" } },
            requests: { $sum: 1 },
            completed: {
              $sum: { $cond: [{ $eq: ["$donationStatus", "done"] }, 1, 0] },
            },
            pending: {
              $sum: { $cond: [{ $eq: ["$donationStatus", "pending"] }, 1, 0] },
            },
          },
        };
      } else if (timeframe === "weekly") {
        // Last 12 weeks
        dateFormat = "%Y-W%U";
        periods = 12;
        groupStage = {
          $group: {
            _id: { $dateToString: { format: dateFormat, date: "$createdAt" } },
            requests: { $sum: 1 },
            completed: {
              $sum: { $cond: [{ $eq: ["$donationStatus", "done"] }, 1, 0] },
            },
            pending: {
              $sum: { $cond: [{ $eq: ["$donationStatus", "pending"] }, 1, 0] },
            },
          },
        };
      } else {
        // Last 6 months
        dateFormat = "%Y-%m";
        periods = 6;
        groupStage = {
          $group: {
            _id: { $dateToString: { format: dateFormat, date: "$createdAt" } },
            requests: { $sum: 1 },
            completed: {
              $sum: { $cond: [{ $eq: ["$donationStatus", "done"] }, 1, 0] },
            },
            pending: {
              $sum: { $cond: [{ $eq: ["$donationStatus", "pending"] }, 1, 0] },
            },
          },
        };
      }

      // Calculate date range
      const endDate = new Date(currentDate);
      const startDate = new Date(currentDate);

      if (timeframe === "daily") {
        startDate.setDate(startDate.getDate() - periods);
      } else if (timeframe === "weekly") {
        startDate.setDate(startDate.getDate() - periods * 7);
      } else {
        startDate.setMonth(startDate.getMonth() - periods);
      }

      // Get donation trends
      const donationTrends = await donationsCollection
        .aggregate([
          {
            $match: {
              createdAt: { $gte: startDate, $lte: endDate },
            },
          },
          groupStage,
          { $sort: { _id: 1 } },
        ])
        .toArray();

      // Get user registration trends
      const userTrends = await usersCollection
        .aggregate([
          {
            $match: {
              createdAt: { $gte: startDate, $lte: endDate },
              role: "donor",
            },
          },
          {
            $group: {
              _id: {
                $dateToString: { format: dateFormat, date: "$createdAt" },
              },
              newUsers: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
        ])
        .toArray();

      // Get funding trends
      const fundingTrends = await fundingCollection
        .aggregate([
          {
            $match: {
              createdAt: { $gte: startDate, $lte: endDate },
              paymentStatus: "completed",
            },
          },
          {
            $group: {
              _id: {
                $dateToString: { format: dateFormat, date: "$createdAt" },
              },
              amount: { $sum: "$amount" },
              count: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
        ])
        .toArray();

      // Create a complete date range and merge data
      const trendData = [];
      const donationMap = new Map(
        donationTrends.map((item) => [item._id, item])
      );
      const userMap = new Map(userTrends.map((item) => [item._id, item]));
      const fundingMap = new Map(fundingTrends.map((item) => [item._id, item]));

      // Generate all periods and fill missing data
      for (let i = periods - 1; i >= 0; i--) {
        const date = new Date(currentDate);
        let periodKey, displayName;

        if (timeframe === "daily") {
          date.setDate(date.getDate() - i);
          periodKey = date.toISOString().split("T")[0];
          displayName = date.toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
          });
        } else if (timeframe === "weekly") {
          date.setDate(date.getDate() - i * 7);
          const year = date.getFullYear();
          const week = Math.ceil(
            (date.getDate() + new Date(year, 0, 1).getDay()) / 7
          );
          periodKey = `${year}-W${week.toString().padStart(2, "0")}`;
          displayName = `Week ${periods - i}`;
        } else {
          date.setMonth(date.getMonth() - i);
          periodKey = `${date.getFullYear()}-${(date.getMonth() + 1).toString().padStart(2, "0")}`;
          displayName = date.toLocaleDateString("en-US", { month: "short" });
        }

        const donation = donationMap.get(periodKey) || {
          requests: 0,
          completed: 0,
          pending: 0,
        };
        const user = userMap.get(periodKey) || { newUsers: 0 };
        const funding = fundingMap.get(periodKey) || { amount: 0, count: 0 };

        trendData.push({
          period: displayName,
          periodKey,
          requests: donation.requests,
          completed: donation.completed,
          pending: donation.pending,
          newUsers: user.newUsers,
          fundingAmount: funding.amount,
          fundingCount: funding.count,
        });
      }

      res.json({
        timeframe,
        data: trendData,
        summary: {
          totalRequests: trendData.reduce(
            (sum, item) => sum + item.requests,
            0
          ),
          totalCompleted: trendData.reduce(
            (sum, item) => sum + item.completed,
            0
          ),
          totalNewUsers: trendData.reduce(
            (sum, item) => sum + item.newUsers,
            0
          ),
          totalFunding: trendData.reduce(
            (sum, item) => sum + item.fundingAmount,
            0
          ),
        },
      });
    } catch (error) {
      console.error("Get trend data error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// ===== CONTACT MANAGEMENT ROUTES (ADMIN) =====

// Get all contact messages (admin/volunteer)
app.get(
  "/admin/contacts",
  authenticateToken,
  requireAdminOrVolunteer,
  async (req, res) => {
    try {
      const { page = 1, limit = 10, status } = req.query;
      const pageNum = parseInt(page);
      const limitNum = parseInt(limit);
      const skip = (pageNum - 1) * limitNum;

      let query = {};
      if (status) {
        query.status = status;
      }

      const total = await contactCollection.countDocuments(query);
      const contacts = await contactCollection
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .toArray();

      res.json({
        contacts,
        total,
        page: pageNum,
        totalPages: Math.ceil(total / limitNum),
      });
    } catch (error) {
      console.error("Get contacts error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// Update contact message status (admin/volunteer)
app.patch(
  "/admin/contacts/:id/status",
  authenticateToken,
  requireAdminOrVolunteer,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { status } = req.body;

      if (!ObjectId.isValid(id)) {
        return res.status(400).json({ message: "Invalid contact ID" });
      }

      if (!["new", "read", "replied"].includes(status)) {
        return res.status(400).json({ message: "Invalid status" });
      }

      await contactCollection.updateOne(
        { _id: new ObjectId(id) },
        { $set: { status, updatedAt: new Date() } }
      );

      res.json({ message: "Contact status updated successfully" });
    } catch (error) {
      console.error("Update contact status error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// ===== BLOG MANAGEMENT ROUTES (ADMIN) =====

// Get all blogs with filtering (admin/volunteer)
app.get(
  "/admin/blogs",
  authenticateToken,
  requireAdminOrVolunteer,
  async (req, res) => {
    try {
      const { page = 1, limit = 10, status } = req.query;
      const pageNum = parseInt(page);
      const limitNum = parseInt(limit);
      const skip = (pageNum - 1) * limitNum;

      let query = {};
      if (status && ["draft", "published"].includes(status)) {
        query.status = status;
      }

      const total = await blogsCollection.countDocuments(query);
      const blogs = await blogsCollection
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .toArray();

      res.json({
        blogs,
        total,
        page: pageNum,
        totalPages: Math.ceil(total / limitNum),
      });
    } catch (error) {
      console.error("Get admin blogs error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// Create new blog (admin/volunteer)
app.post(
  "/admin/blogs",
  authenticateToken,
  requireActiveUser,
  requireAdminOrVolunteer,
  async (req, res) => {
    try {
      const { title, thumbnail, content } = req.body;

      // Validate required fields
      if (!title || !content) {
        return res.status(400).json({
          message: "Title and content are required",
        });
      }

      const newBlog = {
        title,
        thumbnail: thumbnail || "",
        content,
        status: "draft", // Default status
        authorId: new ObjectId(req.user.userId),
        authorName: req.user.email, // Will be populated from user data
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      // Get author name from user collection
      const author = await usersCollection.findOne(
        { _id: new ObjectId(req.user.userId) },
        { projection: { name: 1 } }
      );
      if (author) {
        newBlog.authorName = author.name;
      }

      const result = await blogsCollection.insertOne(newBlog);

      res.status(201).json({
        message: "Blog created successfully",
        blog: { ...newBlog, _id: result.insertedId },
      });
    } catch (error) {
      console.error("Create blog error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// Update blog (admin/volunteer)
app.put(
  "/admin/blogs/:id",
  authenticateToken,
  requireActiveUser,
  requireAdminOrVolunteer,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { title, thumbnail, content } = req.body;

      if (!ObjectId.isValid(id)) {
        return res.status(400).json({ message: "Invalid blog ID" });
      }

      // Validate required fields
      if (!title || !content) {
        return res.status(400).json({
          message: "Title and content are required",
        });
      }

      const updateData = {
        title,
        thumbnail: thumbnail || "",
        content,
        updatedAt: new Date(),
      };

      const result = await blogsCollection.updateOne(
        { _id: new ObjectId(id) },
        { $set: updateData }
      );

      if (result.matchedCount === 0) {
        return res.status(404).json({ message: "Blog not found" });
      }

      res.json({ message: "Blog updated successfully" });
    } catch (error) {
      console.error("Update blog error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// Update blog status - publish/unpublish (admin only)
app.patch(
  "/admin/blogs/:id/status",
  authenticateToken,
  requireAdmin,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { status } = req.body;

      if (!ObjectId.isValid(id)) {
        return res.status(400).json({ message: "Invalid blog ID" });
      }

      if (!["draft", "published"].includes(status)) {
        return res
          .status(400)
          .json({ message: "Invalid status. Must be 'draft' or 'published'" });
      }

      const result = await blogsCollection.updateOne(
        { _id: new ObjectId(id) },
        { $set: { status, updatedAt: new Date() } }
      );

      if (result.matchedCount === 0) {
        return res.status(404).json({ message: "Blog not found" });
      }

      const action = status === "published" ? "published" : "unpublished";
      res.json({ message: `Blog ${action} successfully` });
    } catch (error) {
      console.error("Update blog status error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// Delete blog (admin only)
app.delete(
  "/admin/blogs/:id",
  authenticateToken,
  requireAdmin,
  async (req, res) => {
    try {
      const { id } = req.params;

      if (!ObjectId.isValid(id)) {
        return res.status(400).json({ message: "Invalid blog ID" });
      }

      const result = await blogsCollection.deleteOne({ _id: new ObjectId(id) });

      if (result.deletedCount === 0) {
        return res.status(404).json({ message: "Blog not found" });
      }

      res.json({ message: "Blog deleted successfully" });
    } catch (error) {
      console.error("Delete blog error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// Get single blog by ID (admin/volunteer)
app.get(
  "/admin/blogs/:id",
  authenticateToken,
  requireAdminOrVolunteer,
  async (req, res) => {
    try {
      const { id } = req.params;

      if (!ObjectId.isValid(id)) {
        return res.status(400).json({ message: "Invalid blog ID" });
      }

      const blog = await blogsCollection.findOne({ _id: new ObjectId(id) });

      if (!blog) {
        return res.status(404).json({ message: "Blog not found" });
      }

      res.json({ blog });
    } catch (error) {
      console.error("Get blog error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// ===== FUNDING ROUTES =====

// Get all funding records (admin/volunteer)
app.get(
  "/admin/funding",
  authenticateToken,
  requireAdminOrVolunteer,
  async (req, res) => {
    try {
      const { page = 1, limit = 10 } = req.query;
      const pageNum = parseInt(page);
      const limitNum = parseInt(limit);
      const skip = (pageNum - 1) * limitNum;

      const total = await fundingCollection.countDocuments();
      const funding = await fundingCollection
        .find({})
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .toArray();

      res.json({
        funding,
        total,
        page: pageNum,
        totalPages: Math.ceil(total / limitNum),
      });
    } catch (error) {
      console.error("Get funding error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// Create funding record (authenticated users)
app.post("/funding", authenticateToken, requireActiveUser, async (req, res) => {
  try {
    const { amount, paymentMethod = "stripe", transactionId } = req.body;

    // Validate required fields
    if (!amount || amount <= 0) {
      return res.status(400).json({
        message: "Valid amount is required",
      });
    }

    // Get user details
    const user = await usersCollection.findOne(
      { _id: new ObjectId(req.user.userId) },
      { projection: { name: 1, email: 1 } }
    );

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const newFunding = {
      userId: new ObjectId(req.user.userId),
      userName: user.name,
      userEmail: user.email,
      amount: parseFloat(amount),
      paymentMethod,
      transactionId: transactionId || `tx_${Date.now()}`,
      status: "completed", // For now, assuming all payments are completed
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await fundingCollection.insertOne(newFunding);

    res.status(201).json({
      message: "Funding record created successfully",
      funding: { ...newFunding, _id: result.insertedId },
    });
  } catch (error) {
    console.error("Create funding error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

// ===== STRIPE PAYMENT ENDPOINTS =====

// Create Stripe payment intent and process funding
app.post(
  "/funding/create-payment-intent",
  authenticateToken,
  requireActiveUser,
  async (req, res) => {
    try {
      const { amount, paymentMethodId, donorName, donorEmail } = req.body;

      // Validate required fields
      if (!amount || !paymentMethodId || !donorName || !donorEmail) {
        return res.status(400).json({
          message:
            "Amount, payment method ID, donor name, and email are required",
        });
      }

      // Validate amount
      if (amount <= 0 || amount > 10000) {
        return res.status(400).json({
          message: "Amount must be between $1 and $10,000",
        });
      }

      // Check if Stripe is configured
      if (!STRIPE_SECRET_KEY) {
        return res.status(500).json({
          message: "Payment processing is not configured on the server",
        });
      }

      // Convert amount to cents for Stripe
      const amountInCents = Math.round(amount * 100);

      try {
        // Create payment intent with Stripe
        const paymentIntent = await stripe.paymentIntents.create({
          amount: amountInCents,
          currency: "usd",
          payment_method: paymentMethodId,
          confirm: true,
          description: `Blood Donation Organization Funding - ${donorName}`,
          metadata: {
            donorName,
            donorEmail,
            userId: req.user.userId,
          },
          return_url: "https://your-website.com/funding", // TODO: Update with actual domain
        });

        // Check payment status
        if (paymentIntent.status === "succeeded") {
          // Create funding record in database
          const fundingRecord = {
            userId: new ObjectId(req.user.userId),
            donorName,
            donorEmail,
            amount: parseFloat(amount),
            paymentMethod: "stripe",
            paymentIntentId: paymentIntent.id,
            transactionId: paymentIntent.id,
            paymentStatus: "completed",
            stripeData: {
              paymentIntentId: paymentIntent.id,
              paymentMethodId,
              status: paymentIntent.status,
            },
            createdAt: new Date(),
            updatedAt: new Date(),
          };

          const result = await fundingCollection.insertOne(fundingRecord);

          res.status(201).json({
            success: true,
            message: "Payment successful! Thank you for your donation.",
            funding: { ...fundingRecord, _id: result.insertedId },
            paymentIntent: {
              id: paymentIntent.id,
              status: paymentIntent.status,
              amount: paymentIntent.amount,
            },
          });
        } else {
          // Handle other payment statuses
          res.status(400).json({
            success: false,
            message: "Payment was not successful",
            paymentIntent: {
              id: paymentIntent.id,
              status: paymentIntent.status,
            },
          });
        }
      } catch (stripeError) {
        console.error("Stripe error:", stripeError);

        // Handle specific Stripe errors
        let errorMessage = "Payment failed. Please try again.";

        if (stripeError.type === "StripeCardError") {
          errorMessage = stripeError.message;
        } else if (stripeError.type === "StripeInvalidRequestError") {
          errorMessage = "Invalid payment information.";
        } else if (stripeError.type === "StripeAPIError") {
          errorMessage = "Payment service temporarily unavailable.";
        }

        res.status(400).json({
          success: false,
          type: stripeError.type,
          message: errorMessage,
        });
      }
    } catch (error) {
      console.error("Payment processing error:", error);
      res.status(500).json({
        message: "Internal server error during payment processing",
      });
    }
  }
);

// Get funding statistics (admin/volunteer only)
app.get(
  "/funding/stats",
  authenticateToken,
  requireAdminOrVolunteer,
  async (req, res) => {
    try {
      // Calculate total funding amount
      const totalAmountResult = await fundingCollection
        .aggregate([
          {
            $match: { paymentStatus: "completed" },
          },
          {
            $group: {
              _id: null,
              totalAmount: { $sum: "$amount" },
              totalDonors: { $sum: 1 },
            },
          },
        ])
        .toArray();

      // Calculate unique donors
      const uniqueDonorsResult = await fundingCollection
        .aggregate([
          {
            $match: { paymentStatus: "completed" },
          },
          {
            $group: {
              _id: "$donorEmail",
              totalDonated: { $sum: "$amount" },
            },
          },
          {
            $group: {
              _id: null,
              uniqueDonors: { $sum: 1 },
              totalAmount: { $sum: "$totalDonated" },
            },
          },
        ])
        .toArray();

      const stats = {
        totalAmount:
          totalAmountResult.length > 0 ? totalAmountResult[0].totalAmount : 0,
        totalDonors:
          uniqueDonorsResult.length > 0
            ? uniqueDonorsResult[0].uniqueDonors
            : 0,
        averageAmount: 0,
      };

      // Calculate average donation
      if (stats.totalDonors > 0) {
        stats.averageAmount = stats.totalAmount / stats.totalDonors;
      }

      res.json(stats);
    } catch (error) {
      console.error("Get funding stats error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// Get funding records (admin/volunteer only)
app.get(
  "/funding",
  authenticateToken,
  requireAdminOrVolunteer,
  async (req, res) => {
    try {
      const { page = 1, limit = 10 } = req.query;
      const pageNum = parseInt(page);
      const limitNum = parseInt(limit);
      const skip = (pageNum - 1) * limitNum;

      // Only show completed payments
      const query = { paymentStatus: "completed" };

      const total = await fundingCollection.countDocuments(query);
      const records = await fundingCollection
        .find(query, {
          projection: {
            donorName: 1,
            donorEmail: 1,
            amount: 1,
            paymentStatus: 1,
            createdAt: 1,
          },
        })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .toArray();

      res.json({
        records,
        total,
        currentPage: pageNum,
        totalPages: Math.ceil(total / limitNum),
      });
    } catch (error) {
      console.error("Get funding records error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// Get funding statistics for admin dashboard (admin/volunteer)
app.get(
  "/admin/funding/stats",
  authenticateToken,
  requireAdminOrVolunteer,
  async (req, res) => {
    try {
      const totalFunding = await fundingCollection
        .aggregate([
          { $match: { paymentStatus: "completed" } },
          {
            $group: {
              _id: null,
              total: { $sum: "$amount" },
              count: { $sum: 1 },
            },
          },
        ])
        .toArray();

      const stats =
        totalFunding.length > 0
          ? {
              totalAmount: totalFunding[0].total,
              totalRecords: totalFunding[0].count,
            }
          : {
              totalAmount: 0,
              totalRecords: 0,
            };

      // Get recent funding records
      const recentFunding = await fundingCollection
        .find({ paymentStatus: "completed" })
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray();

      res.json({
        stats,
        recentFunding,
      });
    } catch (error) {
      console.error("Get admin funding stats error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);

// ===== BASIC PUBLIC ROUTES =====

// Get published blogs (public)
app.get("/public/blogs", async (req, res) => {
  try {
    const { page = 1, limit = 10, search } = req.query;
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = (pageNum - 1) * limitNum;

    let query = { status: "published" };

    // Add search functionality
    if (search) {
      query.$or = [
        { title: { $regex: search, $options: "i" } },
        { content: { $regex: search, $options: "i" } },
      ];
    }

    const total = await blogsCollection.countDocuments(query);
    const blogs = await blogsCollection
      .find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .toArray();

    res.json({
      blogs,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum),
    });
  } catch (error) {
    console.error("Get blogs error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

// Get single published blog (public)
app.get("/public/blogs/:id", async (req, res) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid blog ID" });
    }

    const blog = await blogsCollection.findOne({
      _id: new ObjectId(id),
      status: "published",
    });

    if (!blog) {
      return res
        .status(404)
        .json({ message: "Blog not found or not published" });
    }

    res.json({ blog });
  } catch (error) {
    console.error("Get blog error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

// Get pending donation requests (public)
app.get("/public/donation-requests", async (req, res) => {
  try {
    const { page = 1, limit = 10 } = req.query;
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = (pageNum - 1) * limitNum;

    const total = await donationsCollection.countDocuments({
      donationStatus: "pending",
    });
    const requests = await donationsCollection
      .find(
        { donationStatus: "pending" },
        { projection: { requestMessage: 0 } } // Exclude sensitive info
      )
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .toArray();

    res.json({
      requests,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum),
    });
  } catch (error) {
    console.error("Get public requests error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

// Get single donation request details (public)
app.get("/public/donation-requests/:id", async (req, res) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid request ID" });
    }

    const request = await donationsCollection.findOne(
      { _id: new ObjectId(id) },
      {
        projection: {
          requestMessage: 1,
          recipientName: 1,
          recipientDistrict: 1,
          recipientUpazila: 1,
          hospitalName: 1,
          fullAddress: 1,
          bloodGroup: 1,
          donationDate: 1,
          donationTime: 1,
          donationStatus: 1,
          donorInfo: 1,
          requesterId: 1,
          createdAt: 1,
        },
      }
    );

    if (!request) {
      return res.status(404).json({ message: "Donation request not found" });
    }

    res.json({ request });
  } catch (error) {
    console.error("Get public request details error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

// Search donors (public)
app.get("/public/search-donors", async (req, res) => {
  try {
    const { bloodGroup, district, upazila } = req.query;

    let query = {
      role: "donor",
      status: "active",
    };

    if (bloodGroup) query.bloodGroup = bloodGroup;
    if (district) query.district = district;
    if (upazila) query.upazila = upazila;

    const donors = await usersCollection
      .find(query, {
        projection: {
          name: 1,
          bloodGroup: 1,
          district: 1,
          upazila: 1,
          avatar: 1,
        },
      })
      .toArray();

    res.json({ donors });
  } catch (error) {
    console.error("Search donors error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

// Contact form submission (public)
app.post("/public/contact", async (req, res) => {
  try {
    const { name, email, message } = req.body;

    // Validate required fields
    if (!name || !email || !message) {
      return res.status(400).json({
        message: "Name, email, and message are required",
      });
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({
        message: "Please provide a valid email address",
      });
    }

    // Create contact message
    const contactMessage = {
      name: name.trim(),
      email: email.trim().toLowerCase(),
      message: message.trim(),
      status: "new", // new, read, replied
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await contactCollection.insertOne(contactMessage);

    res.status(201).json({
      message: "Thank you for your message! We'll get back to you soon.",
      contactId: result.insertedId,
    });
  } catch (error) {
    console.error("Contact form error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

// Get public stats (for home page)
app.get("/public/stats", async (req, res) => {
  try {
    const totalUsers = await usersCollection.countDocuments({
      role: "donor",
      status: "active",
    });
    const totalDonations = await donationsCollection.countDocuments({
      donationStatus: "done",
    });
    const pendingRequests = await donationsCollection.countDocuments({
      donationStatus: "pending",
    });

    // Calculate estimated lives saved (assuming 1 donation = 3 lives saved)
    const livesSaved = totalDonations * 3;

    res.json({
      totalDonors: totalUsers,
      totalDonations,
      livesSaved,
      pendingRequests,
    });
  } catch (error) {
    console.error("Get stats error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
});
