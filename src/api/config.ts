/** Base URL of the cloud function (steps 2 and 3). Empty means "not set up yet". */
export const API_BASE: string = import.meta.env.VITE_API_BASE ?? '';
export const apiAvailable = () => API_BASE !== '' && navigator.onLine;
