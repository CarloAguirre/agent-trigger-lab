import { exact } from '../../shared/security/tickets.mjs';
import { toolText, toolUnavailable } from '../../protocol/reply.mjs';
export function executionTool(bridge, name, args) {
    if (['control_taskflow_session_v6102', 'control_project_session_v7'].includes(name)) {
        try {
            return toolText('Estado de la sesión de ejecución.', bridge.sessionCall(args, name === 'control_project_session_v7' ? 2 : 1));
        }
        catch {
            return toolUnavailable('Sesión no disponible. No reintentar automáticamente.');
        }
    }
    if (['get_taskflow_activity_v68', 'get_project_activity_v7'].includes(name)) {
        try {
            if (!exact(args, ['ticket']))
                throw Error('Invalid arguments');
            const payload = bridge.claim(args.ticket, name === 'get_project_activity_v7' ? 2 : 1);
            return toolText(name === 'get_project_activity_v7' ? 'Contexto de actividad autorizado en structuredContent.' : JSON.stringify(payload), payload);
        }
        catch {
            return toolUnavailable('Actividad no disponible. No reintentar automáticamente.');
        }
    }
}
