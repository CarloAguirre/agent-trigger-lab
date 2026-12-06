// Compile-only fixture; never imported by an application entrypoint.
import {useState,useRef,type ReactNode,type ChangeEvent,type MouseEvent} from 'react';
import {createRoot} from 'react-dom/client';

interface Props {label:string;children?:ReactNode;onChange:(value:string)=>void}
function TypedInput({label,children,onChange}:Props){
 const [value,setValue]=useState('');
 const input=useRef<HTMLInputElement>(null);
 function change(event:ChangeEvent<HTMLInputElement>){
  setValue(event.currentTarget.value);
  onChange(event.currentTarget.value);
 }
 function focus(event:MouseEvent<HTMLButtonElement>){
  event.preventDefault();
  input.current?.focus();
 }
 return <label>{label}<input ref={input} value={value} onChange={change}/><button type="button" onClick={focus}>Focus</button>{children}</label>;
}
export function checkReactDom(container:HTMLElement){
 const root=createRoot(container);
 root.render(<TypedInput label="Fixture" onChange={value=>value.toUpperCase()}/>);
 // @ts-expect-error label is required
 root.render(<TypedInput onChange={()=>{}}/>);
 // @ts-expect-error label must be a string
 root.render(<TypedInput label={123} onChange={()=>{}}/>);
 // @ts-expect-error callback receives a string, not a number
 root.render(<TypedInput label="Fixture" onChange={(value:number)=>value.toFixed()}/>);
 root.unmount();
}
