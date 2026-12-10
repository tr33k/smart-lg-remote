// Wake-on-LAN is done by app/backend-local.js through the native bridge; this only satisfies the import.
export default { createSocket() { throw new Error('UDP is provided by the native bridge'); } };
