import { sessionStorage } from './session-storage';
import { SelfNamePrompts } from './self-name';

export const selfNamePrompts = new SelfNamePrompts(sessionStorage);
