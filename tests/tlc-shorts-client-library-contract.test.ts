import test from 'node:test';
import assert from 'node:assert/strict';
import {libraryCommandPath,libraryPath,type LibraryCommand} from '../src/features/shorts/shortsLibraryContract';
test('typed library wire contract maps all commands to exact fixed routes',()=>{
 const commands:[LibraryCommand,string][]=[
 [{action:'save',shortId:'s1',expectedRevision:0},'/commands'],
 [{action:'remove',shortId:'s1',expectedRevision:1},'/commands'],
 [{action:'set-preferences',categories:['property-tour'],consent:true,expectedRevision:1},'/commands'],
 [{action:'clear-saves',expectedRevision:1},'/commands'],
 [{action:'disable-personalization',expectedRevision:1},'/preferences/disable'],
 [{action:'purge-revoked-preferences',expectedRevision:1},'/preferences/purge'],
 [{action:'clear-library',expectedRevision:1},'/clear']];
 for(const [command,suffix] of commands)assert.equal(libraryCommandPath(command),libraryPath+suffix);
});
