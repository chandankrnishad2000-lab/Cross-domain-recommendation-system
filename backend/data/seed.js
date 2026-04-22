/**
 * Database seeding script.
 * Usage: node data/seed.js
 *
 * Seeds the MongoDB database with sample products and a demo user.
 * Clears existing data before seeding.
 */

require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const Product = require('../models/Product');
const User = require('../models/User');
const { products, sampleUsers } = require('./seedData');

const seedDB = async () => {
  try {
    const mongoURI = process.env.MONGO_URI || 'mongodb://localhost:27017/recommendhub';
    await mongoose.connect(mongoURI);
    console.log('✅ Connected to MongoDB for seeding');

    // Clear existing data
    await Product.deleteMany({});
    await User.deleteMany({});
    console.log('🗑️  Cleared existing data');

    // Seed products
    const insertedProducts = await Product.insertMany(products);
    console.log(`📦 Seeded ${insertedProducts.length} products`);

    // Seed users (with hashed passwords)
    for (const userData of sampleUsers) {
      const salt = await bcrypt.genSalt(10);
      const hashedPassword = await bcrypt.hash(userData.password, salt);
      await User.create({ ...userData, password: hashedPassword });
    }
    console.log(`👤 Seeded ${sampleUsers.length} users`);

    console.log('\n🎉 Database seeded successfully!');
    console.log('   Demo login: demo@recommendhub.com / demo123');
    process.exit(0);
  } catch (error) {
    console.error('❌ Seeding failed:', error.message);
    process.exit(1);
  }
};

seedDB();
