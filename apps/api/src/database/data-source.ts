import 'reflect-metadata';
import {DataSource} from 'typeorm';
import {databaseOptions} from './database.options.js';
import {loadApiConfig} from '../config/api-config.js';

// Explicit CLI entry; importing the normal HTTP app does not connect to DB.
export default new DataSource(databaseOptions(loadApiConfig().databaseUrl));
