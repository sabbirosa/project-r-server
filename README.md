# Project R Server

Blood Donation Application Backend API

## Setup Instructions

1. **Install Dependencies**
```bash
npm install
```

2. **Environment Variables**
Create a `.env` file in the root directory with the following variables:

```env
# Server Configuration
PORT=8000

# Database Configuration
MONGODB_URI=mongodb://localhost:27017/project-r
# OR for MongoDB Atlas:
# MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/project-r?retryWrites=true&w=majority

# JWT Configuration
JWT_SECRET=your-super-secret-jwt-key-change-this-in-production

# Node Environment
NODE_ENV=development
```

3. **Database Setup**
- Install MongoDB locally OR use MongoDB Atlas
- The application will create the required collections automatically
- Database name: `project-r`
- Collections: `users`, `donations`, `blogs`, `funding`

4. **Start the Server**

Development mode:
```bash
npm run dev
```

Production mode:
```bash
npm start
```

## API Endpoints

### Authentication Routes
- `POST /auth/register` - User registration
- `POST /auth/login` - User login  
- `GET /auth/profile` - Get user profile (protected)
- `PUT /auth/profile` - Update user profile (protected)
- `GET /auth/verify` - Verify JWT token (protected)

### Donation Request Routes
- `GET /donations` - Get all donation requests (protected)
- `GET /donations/my-requests` - Get user's donation requests (protected)
- `GET /donations/recent` - Get recent donation requests (protected)
- `GET /donations/:id` - Get single donation request (protected)
- `POST /donations` - Create donation request (protected)
- `PUT /donations/:id` - Update donation request (protected)
- `PATCH /donations/:id/status` - Update donation status (protected)
- `POST /donations/:id/confirm` - Confirm donation (protected)
- `DELETE /donations/:id` - Delete donation request (protected)
- `GET /donations/stats` - Get donation statistics (admin/volunteer)

### Admin Routes
- `GET /admin/users` - Get all users (admin only)
- `PATCH /admin/users/:id/status` - Update user status (admin only)
- `PATCH /admin/users/:id/role` - Update user role (admin only)
- `GET /admin/dashboard/stats` - Get dashboard statistics (admin/volunteer)

### Blog Management Routes (Admin/Volunteer)
- `GET /admin/blogs` - Get all blogs with filtering by status (admin/volunteer)
- `GET /admin/blogs/:id` - Get single blog by ID (admin/volunteer)
- `POST /admin/blogs` - Create new blog (admin/volunteer)
- `PUT /admin/blogs/:id` - Update/edit blog (admin/volunteer)
- `PATCH /admin/blogs/:id/status` - Publish/unpublish blog (admin only)
- `DELETE /admin/blogs/:id` - Delete blog (admin only)

### Funding Routes
- `GET /admin/funding` - Get all funding records with pagination (admin/volunteer)
- `POST /funding` - Create funding record (authenticated users)
- `GET /funding/stats` - Get funding statistics and recent records (admin/volunteer)

### Public Routes
- `GET /public/blogs` - Get published blogs
- `GET /public/donation-requests` - Get pending donation requests
- `GET /public/search-donors` - Search donors by criteria

## Database Schema

### Users Collection
```javascript
{
  _id: ObjectId,
  email: String,
  password: String (hashed),
  name: String,
  avatar: String,
  bloodGroup: String,
  district: String,
  upazila: String,
  role: String, // "donor", "volunteer", "admin"
  status: String, // "active", "blocked"
  createdAt: Date,
  updatedAt: Date
}
```

### Donations Collection
```javascript
{
  _id: ObjectId,
  requesterId: ObjectId,
  requesterName: String,
  requesterEmail: String,
  recipientName: String,
  recipientDistrict: String,
  recipientUpazila: String,
  hospitalName: String,
  fullAddress: String,
  bloodGroup: String,
  donationDate: Date,
  donationTime: String,
  requestMessage: String,
  donationStatus: String, // "pending", "inprogress", "done", "canceled"
  donorInfo: {
    donorId: ObjectId,
    name: String,
    email: String
  },
  createdAt: Date,
  updatedAt: Date
}
```

### Blogs Collection
```javascript
{
  _id: ObjectId,
  title: String,
  thumbnail: String,
  content: String,
  status: String, // "draft", "published"
  authorId: ObjectId,
  authorName: String,
  createdAt: Date,
  updatedAt: Date
}
```

### Funding Collection
```javascript
{
  _id: ObjectId,
  userId: ObjectId,
  userName: String,
  userEmail: String,
  amount: Number,
  paymentMethod: String, // "stripe", etc.
  transactionId: String,
  status: String, // "completed", "pending", "failed"
  createdAt: Date,
  updatedAt: Date
}
```

## Features

- **JWT Authentication** with role-based access control
- **User Management** (registration, login, profile updates)
- **Donation Request Management** (CRUD operations)
- **Status Tracking** (pending, inprogress, done, canceled)
- **Admin Dashboard** with user management and statistics
- **Blog Management** (create, edit, publish/unpublish, delete blogs)
- **Content Management** with draft/published status control
- **Funding System** with payment tracking and statistics
- **Pagination** and filtering support on all major endpoints
- **Input Validation** and error handling
- **Security Features** (password hashing, blocked user restrictions)

## Default Roles

- **Donor**: Can create, view, edit, and delete their own donation requests
- **Volunteer**: Can view and update status of all donation requests
- **Admin**: Full access to all features including user management

## Security Notes

- Passwords are hashed using bcryptjs
- JWT tokens expire in 24 hours
- Blocked users cannot create donation requests
- Role-based authorization for sensitive endpoints
- Input validation on all endpoints

## Development

The server uses MongoDB for data storage and Express.js for the web framework. All routes are properly documented and include error handling.

For any issues or questions, please check the server logs for detailed error messages. 