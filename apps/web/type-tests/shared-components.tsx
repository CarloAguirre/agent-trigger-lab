// Compile-only fixture for the real shared components, never an entrypoint.
import {Icon,Panel,Metric,Empty,Heading,Badge,Modal,Field,KV} from '../src/components';
export function validSharedComponents(){
 return <><Icon name="folder" size={18}/><Panel title="Panel" extra={<Badge tone="good">OK</Badge>}><Metric label="HH" value={0}/></Panel><Empty title="Empty"/><Heading title="Heading"/><Modal title="Details" onClose={()=>{}} closeDisabled={false}><Field label="Name"><input/></Field><KV rows={ [['Count',0],['Link',<code>sha</code>],['Missing',null]]}/></Modal></>;
}
export function invalidSharedComponents(){
 // @ts-expect-error unknown icon name
 const icon=<Icon name="not-a-real-icon"/>;
 // @ts-expect-error modal close callback required
 const modal=<Modal title="Details"/>;
 // @ts-expect-error modal title is also an accessible string label
 const title=<Modal title={<b>Title</b>} onClose={()=>{}}/>;
 // @ts-expect-error dimension must be numeric
 const size=<Icon name="folder" size="18"/>;
 // @ts-expect-error rows must contain key/value pairs
 const rows=<KV rows={ [['Only key']]}/>;
 return <>{icon}{modal}{title}{size}{rows}</>;
}
