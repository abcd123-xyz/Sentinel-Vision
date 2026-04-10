module.exports = {
  apps: [
    {
      name: 'sentinel-vision',
      script: 'server/index.ts',
      interpreter: 'tsx',
      cwd: __dirname,
      env: {
        NODE_ENV: 'production',
        PORT: 5000,
      },
      // Restart if it crashes
      autorestart: true,
      // Restart if memory exceeds 1GB
      max_memory_restart: '1G',
      // Log files
      out_file: './logs/out.log',
      error_file: './logs/error.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
    },
  ],
};
