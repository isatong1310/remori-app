import { sessionStorage } from './session-storage';
import { IntroMemory } from './intro';
import { OwnerEmailMemory } from './owner-email';

export const introMemory = new IntroMemory(sessionStorage);
export const ownerEmailMemory = new OwnerEmailMemory(sessionStorage);
