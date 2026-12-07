// Synthetic acceptance only, pinned to tester_agent_lab's unchanged baseline.
import {xlsxFixture} from './xlsx-workbook.mjs';
export const acceptanceRepository='CarloAguirre/tester_agent_lab';
export const acceptanceBase='2afcb74ef1e8dd6b9eddb3eaee5d22d0ceebb397';
export const acceptanceTasks=Object.freeze([
 {wbs:'T01.001',title:'Agregar endpoint de estado sintético',path:'apps/api/src/app.ts',dependencies:[],description:'Sin dependencias. Modifica únicamente apps/api/src/app.ts. Agrega GET /api/status con HTTP 200 y JSON {"service":"tester-agent-lab","status":"ready"}. Conserva GET /api/health, rutas existentes y pruebas. No modifiques contratos, CI ni dependencias.'},
 {wbs:'T01.002',title:'Mostrar indicador estático del laboratorio',path:'apps/web/src/App.tsx',dependencies:[],description:'Sin dependencias; paralela a T01.001. Modifica únicamente apps/web/src/App.tsx. Conserva el título Tester Agent Lab y agrega texto visible "Validación multiagente v9". No consumir endpoints, no modificar CI ni dependencias.'},
 {wbs:'T02.001',title:'Documentar cambios integrados',path:'README.md',dependencies:['T01.001','T01.002'],description:'Depende de T01.001 y T01.002. Modifica únicamente README.md. Documenta el endpoint de estado y el indicador estático realmente implementados y cómo verificar ambos. Preserva las instrucciones existentes. No modifiques código, CI ni pruebas.'},
 {wbs:'T03.001',title:'Aceptación QA humana',path:null,dependencies:['T02.001'],description:'Depende de T02.001. QA externo humano: verifica GET /api/status, GET /api/health, indicador visible y evidencia CI/CD de los tres PR. Sin archivos ni commits. No desplegar.'}
]);
export function parallelEdtSheets(){
 return {EDT_Detalle:[
  ['WBS','Tramo','Fase','Módulo','Submódulo','Actividad / entregable','Fuente','Perfil','Equipo Kora','Dev','QA','HH base','Descripción específica'],
  ...acceptanceTasks.map((a,i)=>[a.wbs,i<2?'A':i===2?'B':'C',i===3?'QA':'Dev','TaskFlow','Validación v9',a.title,'EDT sintética',i===3?'QA':'Dev',i===3?'QA':'Desarrollo',i===3?0:1,i===3?1:0,1,a.description])
 ]};
}
export const createParallelEdt=()=>xlsxFixture(parallelEdtSheets());
