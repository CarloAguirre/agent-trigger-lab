// Explicit original EDT opt-in. Never infer functional completion from a
// title, free-form prose or a green build. All acceptance must be mechanical.
export const existingVerificationPrefix='ACC_VERIFY_EXISTING: ';
export function existingVerification(activity:unknown):{visual:boolean}|null{
 if(!activity||typeof activity!=='object'||Array.isArray(activity))return null;
 const a=activity as Record<string,unknown>;
 if(a.mode!=='AGENT')return null;
 const visual=a.description===existingVerificationPrefix+'build,test,visual';
 const marker=existingVerificationPrefix+(visual?'build,test,visual':'build,test');
 if(a.description!==marker||a.objective!==marker||a.validation!==marker)return null;
 const expected=['npm run build','npm test',...(visual?['Pixel Perfect']:[])],acceptance=a.acceptance;
 if(!Array.isArray(acceptance)||acceptance.length!==expected.length||!expected.every(v=>acceptance.includes(v)))return null;
 return {visual};
}
