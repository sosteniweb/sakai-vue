import { ref, onUnmounted, getCurrentInstance } from 'vue';
import { getTaskStatusApi } from '@/api/tasks';

const DEFAULT_OPTIONS = { interval: 5000, maxRetries: 360 };

/**
 * Composable to poll a task until it completes or fails.
 *
 * Usage:
 *   await startPolling(taskId)
 *   await startPolling(taskId, { interval, maxRetries })
 *   startPolling(taskId, onComplete)            // onComplete(result) on success
 *   startPolling(taskId, onComplete, options)
 *
 * Polls sequentially (next request only after the previous one finishes),
 * so requests never pile up.
 * @returns {Object} - Polling state and start/stop functions.
 */
export function useTaskPolling() {
    const isProcessing = ref(false);
    const taskStatus = ref(null); // 'pending', 'processing', 'completed', 'failed'
    const taskResult = ref(null);
    const taskError = ref(null);
    const progress = ref(0);

    let timeoutId = null;
    let stopped = false;

    const clear = () => {
        if (timeoutId) {
            clearTimeout(timeoutId);
            timeoutId = null;
        }
    };

    const startPolling = (taskId, onCompleteOrOptions, maybeOptions) => {
        const onComplete = typeof onCompleteOrOptions === 'function' ? onCompleteOrOptions : null;
        const userOptions = onComplete ? maybeOptions : onCompleteOrOptions;
        const options = { ...DEFAULT_OPTIONS, ...(userOptions || {}) };
        const interval = Number(options.interval) > 0 ? Number(options.interval) : DEFAULT_OPTIONS.interval;
        const maxRetries = Number(options.maxRetries) > 0 ? Number(options.maxRetries) : DEFAULT_OPTIONS.maxRetries;

        // Cancel any previous polling from this instance
        clear();
        stopped = false;

        isProcessing.value = true;
        taskStatus.value = 'pending';
        taskResult.value = null;
        taskError.value = null;
        progress.value = 0;

        let attempts = 0;

        return new Promise((resolve, reject) => {
            const fail = (message) => {
                clear();
                taskError.value = message;
                isProcessing.value = false;
                reject(new Error(message));
            };

            const tick = async () => {
                if (stopped) return;
                attempts++;

                try {
                    const task = await getTaskStatusApi(taskId);
                    if (stopped) return;

                    taskStatus.value = task?.status;
                    progress.value = task?.progress || 0;

                    if (task?.status === 'completed') {
                        clear();
                        taskResult.value = task.result;
                        isProcessing.value = false;
                        if (onComplete) await onComplete(task.result);
                        resolve(task.result);
                        return;
                    }
                    if (task?.status === 'failed') {
                        fail(task.error || 'Task failed');
                        return;
                    }
                } catch (error) {
                    console.error('Polling error:', error);
                    // Single API error may be a network glitch; keep polling until maxRetries
                }

                if (attempts >= maxRetries) {
                    fail('Tiempo de espera agotado procesando la tarea.');
                    return;
                }

                timeoutId = setTimeout(tick, interval);
            };

            timeoutId = setTimeout(tick, interval);
        });
    };

    const stopPolling = () => {
        stopped = true;
        clear();
        isProcessing.value = false;
    };

    if (getCurrentInstance()) {
        onUnmounted(stopPolling);
    }

    return {
        isProcessing,
        taskStatus,
        taskResult,
        taskError,
        progress,
        startPolling,
        stopPolling
    };
}
