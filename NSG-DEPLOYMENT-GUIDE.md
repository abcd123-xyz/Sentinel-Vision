# NSG Sentinel-Vision Deployment Guide

## Overview
This guide provides comprehensive instructions for deploying the enhanced Sentinel-Vision system for NSG surveillance operations.

## System Architecture

### Core Components
1. **React Frontend** - Command center dashboard with real-time monitoring
2. **Express Backend** - API server with WebSocket support for real-time updates
3. **Enhanced ML Service** - Advanced AI models for comprehensive threat detection
4. **Voice Assistant** - Hands-free operation and alert system
5. **PostgreSQL Database** - Secure data storage with audit trails

### New NSG-Specific Features
- **Facial Recognition with Watchlist** - Identify persons of interest
- **Behavior Analysis** - Detect suspicious activities and loitering
- **Advanced Weapon Detection** - Enhanced accuracy for security threats
- **Vehicle Monitoring** - Track vehicles in restricted zones
- **Voice Assistant** - Hands-free operation for field personnel
- **Incident Management** - Track and manage security incidents
- **Audit Logging** - Complete system activity logs
- **Multi-level Security** - Classification levels and user roles

## Installation & Setup

### Prerequisites
- Node.js 18+ and npm
- Python 3.9+
- PostgreSQL 14+
- FFmpeg (for audio/video processing)
- Microphone (for voice assistant)

### 1. Database Setup
```bash
# Install PostgreSQL and create database
createdb sentinel_vision_nsg

# Set environment variable
export DATABASE_URL="postgresql://username:password@localhost:5432/sentinel_vision_nsg"
```

### 2. Backend Setup
```bash
# Install dependencies
npm install

# Initialize enhanced database schema
npm run db:init

# Push enhanced schema
npm run db:push
```

### 3. Enhanced ML Service Setup
```bash
cd ml-service

# Create virtual environment
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate

# Install enhanced requirements
pip install -r enhanced_requirements.txt

# Download additional models (optional for better accuracy)
# YOLOv8x for better detection
wget https://github.com/ultralytics/assets/releases/download/v0.0.0/yolov8x.pt

# Start enhanced ML service
python enhanced_app.py
```

### 4. Frontend Setup
```bash
# Install dependencies (if not already done)
npm install

# Start development server
npm run dev:win
```

## NSG-Specific Configuration

### 1. User Roles and Permissions
The system supports multiple user roles:
- **Admin** - Full system access
- **Operator** - Monitor and respond to threats
- **Analyst** - Investigate and analyze threats
- **Viewer** - Read-only access

### 2. Classification Levels
Videos and threats can be classified as:
- **Public** - No restrictions
- **Restricted** - Limited access
- **Confidential** - Need-to-know basis
- **Secret** - Highest security level

### 3. Watchlist Management
Add persons of interest to the facial recognition watchlist:

```bash
# Via API
curl -X POST http://localhost:5001/watchlist/add \
  -F "name=John Doe" \
  -F "threat_level=high" \
  -F "image=@photo.jpg" \
  -F "notes=Suspected individual"
```

### 4. Restricted Zones
Configure areas where vehicle access is monitored:

```bash
# Via API
curl -X POST http://localhost:5001/zones/add \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Perimeter Zone A",
    "coordinates": [[x1,y1], [x2,y2], [x3,y3], [x4,y4]],
    "threat_level": "critical"
  }'
```

### 5. Voice Assistant Commands
Available voice commands (say "Sentinel" followed by command):
- "Sentinel status" - Get system status
- "Sentinel threats" - List recent threats
- "Sentinel critical threats" - List only critical threats
- "Sentinel search for [term]" - Search system
- "Sentinel emergency" - Trigger emergency protocol
- "Sentinel help" - List all commands

## Operational Procedures

### 1. Daily Operations
1. **System Startup**
   - Start ML service: `python enhanced_app.py`
   - Start backend: `npm run dev:win`
   - Activate voice assistant via dashboard

2. **Monitoring**
   - Monitor Command Center dashboard
   - Review real-time alerts
   - Investigate flagged threats

3. **Incident Response**
   - Critical threats trigger immediate alerts
   - Use voice commands for hands-free operation
   - Document actions taken in incident management

### 2. Video Sources Integration
The system supports multiple input sources:
- **Upload** - Manual file upload
- **Drone** - UAV surveillance feeds
- **Body Cam** - Personnel camera feeds
- **CCTV** - Fixed surveillance cameras
- **Robot** - Mobile surveillance robots

### 3. Threat Categories
Enhanced threat detection includes:
- **Weapons** - Firearms, knives, explosives
- **Faces** - Watchlist matches, unknown persons
- **Vehicles** - Unauthorized access, restricted zones
- **Speech** - Threat language, distress calls
- **Behavior** - Loitering, suspicious movement
- **Objects** - Suspicious packages, abandoned items

## Security Considerations

### 1. Data Protection
- All video data encrypted at rest
- Secure API endpoints with authentication
- Audit logs for all system access
- Classification-based access control

### 2. Network Security
- Use HTTPS for all communications
- Implement firewall rules
- Regular security updates
- Monitor for unauthorized access

### 3. Operational Security
- Regular watchlist updates
- Periodic system health checks
- Backup and recovery procedures
- Staff training on system use

## Performance Optimization

### 1. Hardware Recommendations
- **CPU**: Intel i7 or AMD Ryzen 7 (minimum)
- **GPU**: NVIDIA RTX 3060 or better (for ML acceleration)
- **RAM**: 16GB minimum, 32GB recommended
- **Storage**: SSD for database and video storage

### 2. Scaling Considerations
- Use load balancers for multiple ML service instances
- Implement video processing queues for high volume
- Consider distributed storage for large video archives
- Monitor system resources and scale accordingly

## Troubleshooting

### Common Issues
1. **ML Service Connection Failed**
   - Check if service is running on port 5001
   - Verify Python dependencies installed
   - Check firewall settings

2. **Voice Assistant Not Working**
   - Verify microphone permissions
   - Check audio device configuration
   - Ensure SpeechRecognition library installed

3. **Database Connection Issues**
   - Verify PostgreSQL is running
   - Check DATABASE_URL environment variable
   - Ensure database exists and user has permissions

### Logs and Monitoring
- Backend logs: Check console output
- ML service logs: Check Python service output
- Database logs: Check PostgreSQL logs
- System logs: Stored in system_logs table

## Support and Maintenance

### Regular Maintenance
- Update ML models monthly
- Review and update watchlist
- Clean up old video files
- Monitor system performance
- Update security patches

### Contact Information
For technical support and system administration, contact the NSG IT Security team.

## Compliance and Regulations
Ensure deployment complies with:
- Data protection regulations
- Surveillance laws and guidelines
- Internal security policies
- Privacy requirements