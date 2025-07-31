# 🩸 LifeSaver - Blood Donation Management System (Server)

A robust Node.js backend API that powers the Blood Donation Management System, providing secure authentication, data management, and real-time features for connecting blood donors with those in need.

## 🌐 Live Demo & Admin Access

- **Live API URL**: [https://project-r-server.vercel.app](https://project-r-server.vercel.app)
- **Frontend Application**: [https://lifesaver-blood-donation.netlify.app](https://lifesaver-blood-donation.netlify.app)
- **Admin Username**: admin@lifesaver.com
- **Admin Password**: Admin@123456
- **API Documentation**: Available through REST endpoints below

## ✨ Server Features

• **🔐 JWT Authentication System** - Secure token-based authentication with role-based access control

• **👥 User Management APIs** - Complete user CRUD operations with role and status management

• **🩸 Donation Request Management** - Full lifecycle management of blood donation requests with status tracking

• **📊 Analytics & Statistics** - Real-time data aggregation for dashboard analytics and reporting

• **📝 Blog Management System** - Content management APIs with draft/published workflow and rich content support

• **💳 Payment Processing** - Stripe integration for secure donation payments and transaction management

• **🔍 Advanced Search & Filtering** - Optimized database queries with pagination, filtering, and location-based search

• **📍 Location Services** - Bangladesh geographical data integration for district and upazila management

• **🚫 Security & Validation** - Input validation, password hashing, and blocked user restrictions

• **📈 Performance Optimized** - Efficient database queries, proper indexing, and response caching

• **🔄 Real-time Updates** - Live status updates and notifications for donation requests

• **📊 Data Export** - Comprehensive data export capabilities for reports and analytics

## 🛠️ Technology Stack

### Core Backend
- **Node.js** - JavaScript runtime environment
- **Express.js 5** - Fast, minimal web framework
- **MongoDB 6** - NoSQL database with aggregation pipelines
- **Mongoose** - MongoDB object modeling

### Authentication & Security
- **JSON Web Tokens (JWT)** - Stateless authentication
- **bcryptjs** - Password hashing and verification
- **CORS** - Cross-origin resource sharing configuration
- **Input Validation** - Request data sanitization

### Payment & External Services
- **Stripe** - Payment processing and webhook handling
- **Environment Variables** - Secure configuration management

### Development & Deployment
- **Nodemon** - Development server with auto-restart
- **Vercel** - Serverless deployment platform
- **dotenv** - Environment variable management

## 🚀 Quick Start

### Prerequisites
- Node.js 18+ and npm
- MongoDB database (local or Atlas)
- Stripe account for payments

### Installation

1. **Clone the repository**
```bash
git clone https://github.com/your-username/project-r.git
cd project-r/project-r-server
```

2. **Install dependencies**
```bash
npm install
```

3. **Environment Setup**
Create a `.env` file in the root directory:
```env
# Server Configuration
PORT=8000
NODE_ENV=development

# Database Configuration
MONGODB_URI=mongodb://localhost:27017/project-r
# OR for MongoDB Atlas:
# MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/project-r?retryWrites=true&w=majority

# JWT Configuration
JWT_SECRET=your-super-secret-jwt-key-change-this-in-production

# Payment Configuration
STRIPE_SECRET_KEY=your_stripe_secret_key
STRIPE_WEBHOOK_SECRET=your_stripe_webhook_secret
```

4. **Start development server**
```bash
npm run dev
```

5. **Start production server**
```bash
npm start
```

## 📚 API Documentation

### Base URL
- **Development**: `http://localhost:8000`
- **Production**: `https://project-r-server.vercel.app`

### Authentication Endpoints

#### POST `/auth/register`
Register a new user account
```json
{
  "email": "user@example.com",
  "password": "securePassword",
  "name": "John Doe",
  "avatar": "https://example.com/avatar.jpg",
  "bloodGroup": "A+",
  "district": "Dhaka",
  "upazila": "Dhanmondi"
}
```

#### POST `/auth/login`
User login
```json
{
  "email": "user@example.com",
  "password": "securePassword"
}
```

#### GET `/auth/profile` 🔒
Get user profile (requires authentication)

#### PUT `/auth/profile` 🔒
Update user profile (requires authentication)

### Donation Request Endpoints

#### GET `/donations` 🔒
Get all donation requests with pagination and filtering
- Query params: `page`, `limit`, `status`
- Access: Admin, Volunteer

#### GET `/donations/my-requests` 🔒
Get current user's donation requests
- Query params: `page`, `limit`, `status`
- Access: Authenticated users

#### GET `/donations/recent` 🔒
Get recent donation requests
- Query params: `limit`
- Access: Authenticated users

#### POST `/donations` 🔒
Create new donation request
- Access: Active users only

#### PUT `/donations/:id` 🔒
Update donation request
- Access: Request owner or Admin

#### PATCH `/donations/:id/status` 🔒
Update donation status
- Access: Admin, Volunteer, Request participants

#### POST `/donations/:id/confirm` 🔒
Confirm donation participation
- Access: Authenticated users

#### DELETE `/donations/:id` 🔒
Delete donation request
- Access: Request owner or Admin

### Admin Management Endpoints

#### GET `/admin/users` 🔒👑
Get all users with pagination and filtering
- Query params: `page`, `limit`, `status`
- Access: Admin only

#### PATCH `/admin/users/:id/status` 🔒👑
Update user status (active/blocked)
- Access: Admin only

#### PATCH `/admin/users/:id/role` 🔒👑
Update user role (donor/volunteer/admin)
- Access: Admin only

#### GET `/admin/dashboard/stats` 🔒👑
Get dashboard statistics
- Access: Admin, Volunteer

### Blog Management Endpoints

#### GET `/admin/blogs` 🔒👥
Get all blogs with filtering
- Query params: `page`, `limit`, `status`
- Access: Admin, Volunteer

#### POST `/admin/blogs` 🔒👥
Create new blog
- Access: Admin, Volunteer

#### PUT `/admin/blogs/:id` 🔒👥
Update blog content
- Access: Admin, Volunteer

#### PATCH `/admin/blogs/:id/status` 🔒👑
Publish/unpublish blog
- Access: Admin only

#### DELETE `/admin/blogs/:id` 🔒👑
Delete blog
- Access: Admin only

### Funding Endpoints

#### GET `/admin/funding` 🔒👥
Get funding records with pagination
- Access: Admin, Volunteer

#### POST `/funding/create-payment-intent` 🔒
Create Stripe payment intent
- Access: Authenticated users

#### GET `/funding/stats` 🔒👥
Get funding statistics
- Access: Admin, Volunteer

### Public Endpoints

#### GET `/public/blogs`
Get published blogs

#### GET `/public/donation-requests`
Get pending donation requests

#### GET `/public/search-donors`
Search donors by criteria
- Query params: `bloodGroup`, `district`, `upazila`

## 🗂️ Database Schema

### Users Collection
```javascript
{
  _id: ObjectId,
  email: String (unique),
  password: String (hashed),
  name: String,
  avatar: String,
  bloodGroup: String, // A+, A-, B+, B-, AB+, AB-, O+, O-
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
  content: String (HTML),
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
  donorName: String,
  donorEmail: String,
  amount: Number,
  paymentMethod: String, // "stripe"
  paymentIntentId: String,
  transactionId: String,
  paymentStatus: String, // "completed", "pending", "failed"
  stripeData: Object,
  createdAt: Date,
  updatedAt: Date
}
```

## 🔐 Authentication & Authorization

### JWT Token Structure
```javascript
{
  userId: ObjectId,
  email: String,
  role: String,
  iat: Number,
  exp: Number
}
```

### Role Permissions

#### 🔴 Admin
- Full access to all endpoints
- User management capabilities
- Blog publication control
- System analytics access

#### 🟡 Volunteer
- Donation request management
- Blog creation and editing
- Analytics dashboard access
- Limited user interaction

#### 🟢 Donor
- Personal profile management
- Own donation request management
- Donation participation
- Public content access

### Security Middleware
- **authenticateToken**: Validates JWT tokens
- **requireAdmin**: Admin-only access
- **requireAdminOrVolunteer**: Admin/Volunteer access
- **requireActiveUser**: Blocks inactive users

## 🔧 Available Scripts

```bash
npm start           # Start production server
npm run dev         # Start development server with nodemon
npm test           # Run tests (to be implemented)
```

## 📊 API Response Format

### Success Response
```javascript
{
  "success": true,
  "message": "Operation successful",
  "data": { /* response data */ },
  "pagination": { // for paginated responses
    "page": 1,
    "totalPages": 5,
    "total": 50
  }
}
```

### Error Response
```javascript
{
  "success": false,
  "message": "Error description",
  "error": "Detailed error information"
}
```

## 🚀 Deployment

### Vercel Deployment
1. Install Vercel CLI: `npm i -g vercel`
2. Login: `vercel login`
3. Deploy: `vercel --prod`

### Environment Variables (Production)
Set the following in your deployment platform:
- `MONGODB_URI`
- `JWT_SECRET`
- `STRIPE_SECRET_KEY`
- `NODE_ENV=production`

## 🔍 Development Notes

### Database Indexes
Recommended indexes for optimal performance:
```javascript
// Users collection
{ email: 1 } // unique
{ role: 1, status: 1 }

// Donations collection
{ requesterId: 1 }
{ donationStatus: 1 }
{ donationDate: 1 }
{ bloodGroup: 1, recipientDistrict: 1 }

// Blogs collection
{ status: 1, createdAt: -1 }
{ authorId: 1 }
```

### Error Handling
- Comprehensive error catching
- Proper HTTP status codes
- Detailed error logging
- User-friendly error messages

## 📈 Performance Features

- **Database Aggregation**: Efficient data processing
- **Pagination**: Optimized large dataset handling
- **Caching**: Response caching where appropriate
- **Query Optimization**: Indexed searches and filters

## 🧪 Testing

### API Testing
Use tools like Postman or curl to test endpoints:

```bash
# Test user registration
curl -X POST http://localhost:8000/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"password123","name":"Test User","bloodGroup":"A+","district":"Dhaka","upazila":"Dhanmondi"}'
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Make your changes
4. Add tests if applicable
5. Commit changes (`git commit -m 'Add amazing feature'`)
6. Push to branch (`git push origin feature/amazing-feature`)
7. Open a Pull Request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🆘 Support

For API support or questions:
- Email: api-support@lifesaver.com
- GitHub Issues: Create an issue in the repository
- Documentation: Check this README and inline code comments

---

**Powering life-saving connections through robust backend architecture** ❤️ 