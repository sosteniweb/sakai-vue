import { getSocket } from '@/config/socket';
import { getTaskStatusApi } from '@/api/tasks';

const FALLBACK_INTERVAL = 30000; // respaldo si el socket se cae o se pierde el evento
const MAX_WAIT = 60 * 60 * 1000; // 1 hora

/**
 * Espera el resultado de una tarea en background vía socket (evento `task:update`).
 * Como respaldo consulta el estado cada 30 s y al reconectar el socket.
 * La escucha termina al llegar el resultado o tras 1 hora.
 */
export function useTaskSocket() {
    const cleanups = new Set();

    const waitForTask = (taskId, onComplete) => {
        const socket = getSocket();
        const id = String(taskId);
        let done = false;
        let fallbackTimer = null;
        let maxTimer = null;

        return new Promise((resolve, reject) => {
            const cleanup = () => {
                done = true;
                socket.off('task:update', onUpdate);
                socket.off('connect', checkStatus);
                clearTimeout(fallbackTimer);
                clearTimeout(maxTimer);
                cleanups.delete(cleanup);
            };

            const finish = async (status, result, error) => {
                if (done) return;
                cleanup();
                if (status === 'completed') {
                    try {
                        if (onComplete) await onComplete(result);
                        resolve(result);
                    } catch (e) {
                        reject(e);
                    }
                } else {
                    reject(new Error(error || 'La tarea falló.'));
                }
            };

            function onUpdate(payload) {
                if (String(payload?.taskId) !== id) return;
                finish(payload.status, payload.result, payload.error);
            }

            async function checkStatus() {
                if (done) return;
                try {
                    const task = await getTaskStatusApi(id);
                    if (task?.status === 'completed' || task?.status === 'failed') {
                        finish(task.status, task.result, task.error);
                    }
                } catch (e) {
                    console.error('Task status check error:', e);
                }
            }

            const scheduleFallback = () => {
                fallbackTimer = setTimeout(async () => {
                    await checkStatus();
                    if (!done) scheduleFallback();
                }, FALLBACK_INTERVAL);
            };

            socket.on('task:update', onUpdate);
            socket.on('connect', checkStatus);
            scheduleFallback();
            maxTimer = setTimeout(() => finish('failed', null, 'Tiempo de espera agotado procesando la tarea.'), MAX_WAIT);
            cleanups.add(cleanup);
        });
    };

    const stopAll = () => {
        [...cleanups].forEach((fn) => fn());
    };

    // Sin cancelar al desmontar: el resultado se notifica aunque el usuario cambie de página.
    return { waitForTask, stopAll };
}
