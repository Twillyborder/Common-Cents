/* Test page: no offline copy, so it never touches the real app's saved files. */
self.addEventListener('install',()=>self.skipWaiting());
