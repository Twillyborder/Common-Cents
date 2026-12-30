import {defineConfig} from '@playwright/test';
export default defineConfig({
  testDir:'.',
  timeout:45000,
  expect:{timeout:10000},
  fullyParallel:true,
  forbidOnly:!!process.env.CI,
  // One retry absorbs a slow machine. The report still says when a check needed it.
  retries:process.env.CI?1:0,
  reporter:process.env.CI?[['list'],['github'],['html',{open:'never'}]]:'list',
  use:{
    baseURL:'http://localhost:8097',
    viewport:{width:390,height:844},isMobile:true,hasTouch:true,
    locale:'en-US',timezoneId:'America/Chicago',reducedMotion:'reduce',
    serviceWorkers:'block',              // so every request can be seen and answered by neon.js
    screenshot:'only-on-failure',
    // nothing but this machine can be reached, even if a test forgets to block something
    launchOptions:{args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost']}
  },
  webServer:{command:'node server.js',url:'http://localhost:8097/',reuseExistingServer:false}
});
