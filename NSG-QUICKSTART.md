# NSG Sentinel-Vision Quick Start Guide

## Overview
This guide will get you up and running with the enhanced NSG surveillance system in minutes.

## Prerequisites
- Node.js 18+ and npm
- Python 3.9+
- PostgreSQL running
- Git

## Quick Setup (5 minutes)

### 1. Run the Setup Script
```bash
node setup-nsg-enhancements.js
```

### 2. Install Enhanced ML Dependencies
```bash
cd ml-service
python -m venv venv

# Windows
.\venv\Scripts\Activate.ps1
# Linux/Mac
source venv/bin/activate

pip install -r enhanced_requirements.txt
```

### 3. Update Database Schema
```bash
# Back to project root
cd ..
npm run db:push
```

### 4. Start the System
Open 2 terminals:

**Terminal 1 - Backend & Frontend:**
```bash
npm run dev:win
```

**Terminal 2 - Enhanced ML Service:**
```bash
cd ml-service
.\venv\Scripts\Activate.ps1
python enhanced_app.py
```

### 5. Access the System
- **Main Dashboard**: http://localhost:5000
- **Command Center**: http://localhost:5000/command
- **Login**: admin / admin123

## New Features Available

### 🎯 Command Center Dashboard
- Real-time threat monitoring
- System status overview
- Voice assistant control
- Live alert feed

### 🤖 Enhanced ML Capabilities
- Facial recognition with watchlist
- Behavior analysis (loitering, erratic movement)
- Advanced weapon detection
- Vehicle monitoring in restricted zones
- Voice assistant for hands-free operation

### 🔐 NSG-Specific Features
- Multi-level security classifications
- Incident management system
- Audit logging
- Batch processing for archived footage

## Testing the Enhancements

### 1. Upload a Test Video
1. Go to http://localhost:5000/upload
2. Upload any video file
3. Watch real-time processing in Command Center

### 2. Test Voice Assistant
1. Go to Command Center
2. Click "Voice Assistant" button
3. Say "Sentinel status" to test

### 3. View Enhanced Analytics
1. Go to http://localhost:5000/analytics
2. See new threat categorization
3. Review system performance metrics

## Troubleshooting

### ML Service Won't Start
```bash
# Check Python version
python --version

# Reinstall dependencies
pip install -r enhanced_requirements.txt

# Check for missing system dependencies
# Windows: Install Visual C++ Build Tools
# Linux: sudo apt-get install build-essential
```

### Voice Assistant Issues
```bash
# Install audio dependencies
# Windows: pip install pyaudio
# Linux: sudo apt-get install portaudio19-dev python3-pyaudio
```

### Database Connection Issues
```bash
# Check PostgreSQL is running
# Update DATABASE_URL in .env file
npm run db:init
```

## Configuration

### Environment Variables (.env)
```env
DATABASE_URL=postgresql://username:password@localhost:5432/sentinel_vision
ML_SERVICE_URL=http://localhost:5001
NODE_ENV=development
```

### ML Service Configuration
The enhanced ML service automatically:
- Loads YOLOv8 for object detection
- Initializes Whisper for speech recognition
- Sets up facial recognition database
- Configures voice assistant

## Next Steps

1. **Add Watchlist Entries**: Use the Command Center to add persons of interest
2. **Configure Restricted Zones**: Set up vehicle monitoring areas
3. **Customize Threat Categories**: Modify detection thresholds in `enhanced_app.py`
4. **Set Up Production**: Follow NSG-DEPLOYMENT-GUIDE.md for production deployment

## Support

- **Documentation**: See NSG-DEPLOYMENT-GUIDE.md
- **Architecture**: See AGENTS.md
- **Issues**: Check console logs in both terminals

## Security Notes

- Default credentials are for development only
- Change passwords before production use
- Configure proper SSL certificates
- Set up proper database security
- Review audit logs regularly

---

🎉 **You're now running the enhanced NSG Sentinel-Vision surveillance system!**

Visit the Command Center at http://localhost:5000/command to see all the new capabilities in action.