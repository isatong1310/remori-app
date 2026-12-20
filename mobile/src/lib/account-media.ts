import { Directory, Paths } from 'expo-file-system';
export async function clearAccountMedia(userId:string) {
  if(!/^[a-zA-Z0-9_-]+$/.test(userId))throw new Error('Invalid account');
  const directory=new Directory(Paths.document,'pending-media',userId);
  if(directory.exists)directory.delete();
}
