import type {ProjectLaunchProps} from '../src/LaunchModal';
import {ProjectLaunchModal} from '../src/LaunchModal';
import {ActivityDetailModal,type ActivityDetailProps} from '../src/ActivityDetailModal';
import type {RunnerView} from '../src/Runner';
export function modalTypes(launch:ProjectLaunchProps,detail:ActivityDetailProps,runner:RunnerView){
 void runner.call('stop');
 void runner.call('resolve-human',{proposalHash:'fixture',activityId:'row1',evidence:'reviewed'});
 // @ts-expect-error execution resolution requires evidence
 void runner.call('resolve-human',{proposalHash:'fixture',activityId:'row1'});
 // @ts-expect-error unsupported execution action
 void runner.call('deploy');
 // @ts-expect-error numeric IDs are not valid activity IDs
 const invalid=<ActivityDetailModal activity={{id:1,wbs:'T1',title:'Example'}} onClose={()=>{}}/>;
 return <><ProjectLaunchModal {...launch}/><ActivityDetailModal {...detail}/></>;
}
