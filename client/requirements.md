## Packages
framer-motion | Smooth slide-in animations for real-time alerts and page transitions
recharts | Dashboard analytics and threat trend charts
react-dropzone | Drag-and-drop video file uploads
date-fns | Formatting timestamps and military time displays
clsx | Utility for conditional Tailwind classes
tailwind-merge | Utility for merging Tailwind classes

## Notes
- Military dark theme strictly enforced via index.css (#0a0a0a bg, #059669 accents, #dc2626 alerts).
- WebSocket connects to /ws for real-time `threatAlert` and `videoProgress` events.
- File uploads expect multipart/form-data to POST /api/videos/upload.
- Using JetBrains Mono font globally for the tactical/command-center aesthetic.
- Replit Auth is used; custom login form is omitted in favor of Replit OIDC /api/login.
