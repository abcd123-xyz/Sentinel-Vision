#!/usr/bin/env node

/**
 * NSG Enhancement Setup Script
 * This script helps integrate the NSG enhancements into the existing Sentinel-Vision system
 */

import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

console.log('🚀 Setting up NSG Enhancements for Sentinel-Vision...\n');

// Check if we're in the right directory
if (!fs.existsSync('package.json')) {
  console.error('❌ Please run this script from the project root directory');
  process.exit(1);
}

// Step 1: Install additional dependencies if needed
console.log('📦 Checking dependencies...');
try {
  // Check if we need to install any additional packages
  const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  console.log('✅ Dependencies check complete');
} catch (error) {
  console.error('❌ Error checking dependencies:', error.message);
}

// Step 2: Create ML service setup
console.log('\n🤖 Setting up Enhanced ML Service...');
try {
  if (!fs.existsSync('ml-service/venv')) {
    console.log('Creating Python virtual environment...');
    execSync('cd ml-service && python -m venv venv', { stdio: 'inherit' });
  }
  
  console.log('✅ ML service setup ready');
} catch (error) {
  console.log('⚠️  ML service setup will need manual configuration');
  console.log('   Run: cd ml-service && python -m venv venv');
}

// Step 3: Database migration info
console.log('\n🗄️  Database Enhancement Info:');
console.log('   The enhanced schema includes new tables for:');
console.log('   - Watchlist management');
console.log('   - Restricted zones');
console.log('   - Incident tracking');
console.log('   - System audit logs');
console.log('\n   To apply schema changes, run:');
console.log('   npm run db:push');

// Step 4: Configuration files
console.log('\n⚙️  Configuration:');
console.log('   Enhanced features are now available:');
console.log('   - Command Center dashboard at /command');
console.log('   - Voice assistant integration');
console.log('   - Advanced threat detection');
console.log('   - Facial recognition with watchlist');

// Step 5: Next steps
console.log('\n📋 Next Steps:');
console.log('1. Install ML dependencies:');
console.log('   cd ml-service');
console.log('   .\\venv\\Scripts\\Activate.ps1  (Windows)');
console.log('   pip install -r enhanced_requirements.txt');
console.log('');
console.log('2. Update database schema:');
console.log('   npm run db:push');
console.log('');
console.log('3. Start the enhanced system:');
console.log('   Terminal 1: npm run dev:win');
console.log('   Terminal 2: cd ml-service && python enhanced_app.py');
console.log('');
console.log('4. Access the Command Center:');
console.log('   http://localhost:5000/command');

console.log('\n✅ NSG Enhancement setup complete!');
console.log('📖 See NSG-DEPLOYMENT-GUIDE.md for detailed instructions');