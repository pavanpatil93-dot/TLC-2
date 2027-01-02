module.exports = {
  apps: [
    {
      name: 'tlc-2',
      cwd: '/opt/tlc-2',
      script: 'npm',
      args: 'run start',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
        TLC_UPLOADS_DIR: '/opt/tlc-uploads',
      },
    },
  ],
};
