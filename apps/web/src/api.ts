// Compatibility facade. Native modules use their own services.
export * from './shared/services/http-client';
export {hasSession,setSession,clearSession} from './shared/services/session';
export {hh} from './shared/utils/format-hours';
export {readWorkbook} from './modules/projects/domain/read-workbook';
