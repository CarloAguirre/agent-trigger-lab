import React from 'react';
import {Icon,Badge} from '../../../shared/components';
import type {ConnectionProps} from '../types';
export function Connection({icon,title,description,status,tone,action,children}:ConnectionProps){
 return <article className="connection"><div className="connection-top"><div className="connection-icon"><Icon name={icon} size={22}/></div><div className="connection-copy"><h3>{title}</h3><p>{description}</p></div><Badge tone={tone}>{status}</Badge></div>{children&&<div className="connection-detail">{children}</div>}<div className="connection-actions">{action}</div></article>
}
