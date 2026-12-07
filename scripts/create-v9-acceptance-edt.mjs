import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {dirname} from 'node:path';
import {createParallelEdt} from '../fixtures/v9-parallel-edt.mjs';
// Fixed report location and exclusive write: never overwrite an existing EDT.
const output=fileURLToPath(new URL('../reports/acc-v9-parallel-acceptance.xlsx',import.meta.url));
await mkdir(dirname(output),{recursive:true});
await writeFile(output,await createParallelEdt(),{flag:'wx'});
console.log(output);
