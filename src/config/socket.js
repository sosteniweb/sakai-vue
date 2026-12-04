import { io } from 'socket.io-client';
import Cookies from 'js-cookie';
import axiosInstance from './axios.conf';

let socket = null;

// Origen del backend derivado del baseURL de axios (https://sosteniweb.com/api/v1 -> https://sosteniweb.com)
function backendOrigin() {
    try {
        return new URL(axiosInstance.defaults.baseURL).origin;
    } catch {
        return window.location.origin;
    }
}

/**
 * Socket único por pestaña, autenticado con el JWT de la cookie access_token.
 * El token se lee en cada (re)conexión por si cambió.
 */
export function getSocket() {
    if (socket) return socket;
    socket = io(backendOrigin(), {
        auth: (cb) => cb({ token: Cookies.get('access_token') }),
        transports: ['websocket', 'polling'],
        reconnectionDelayMax: 10000
    });
    socket.on('connect_error', (err) => console.warn('Socket:', err?.message));
    return socket;
}

export function disconnectSocket() {
    if (socket) {
        socket.disconnect();
        socket = null;
    }
}
