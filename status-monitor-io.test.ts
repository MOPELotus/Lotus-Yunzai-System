import {expect,test} from 'bun:test';
import {statusDiskDeviceRates, statusNetworkInterface, readStatusIoCounters} from './status-monitor-io.ts';
const snapshot=(at:number,entries:readonly (readonly [string,readonly [bigint,bigint]])[])=>({at,counters:new Map(entries)});
test('only verified idle disks are hidden; active, reset, disappeared and unknown devices remain visible',()=>{
 const before=snapshot(100,[['/sys/devices/block/sda:1',[1n,1n]],['/sys/devices/block/sdb:2',[1n,1n]],['/sys/devices/block/sdc:3',[2n,2n]],['/sys/devices/block/sdd:4',[1n,1n]]]);
 const after=snapshot(1100,[['/sys/devices/block/sda:1',[1n,1n]],['/sys/devices/block/sdb:2',[3n,1n]],['/sys/devices/block/sdc:3',[1n,1n]],['/sys/devices/block/sde:5',[0n,0n]]]);
 expect(statusDiskDeviceRates(before,after)).toEqual([{name:'sdb',rates:[2,0]},{name:'sdc',rates:undefined},{name:'sdd',rates:undefined},{name:'sde',rates:undefined}]);
 expect(statusDiskDeviceRates(before,after,false)[0]).toEqual({name:'sda',rates:[0,0]});
 expect(statusDiskDeviceRates(undefined,after)).toHaveLength(4);
 expect(statusDiskDeviceRates(before,undefined)).toHaveLength(4);
 expect(statusDiskDeviceRates(undefined,undefined)).toEqual([]);
});

test('network interface selection validates configuration and reads explicit virtual devices', async () => {
 expect(statusNetworkInterface({monitor:{networkInterface:'lo'}})).toBe('lo');
 for(const networkInterface of ['../eth0','eth0/../../', 'x'.repeat(16), 1]) expect(statusNetworkInterface({monitor:{networkInterface}})).toBe('');
 if(process.platform === 'linux') {
  const selected=await readStatusIoCounters('lo');
  expect(selected.network?.interfaces).toEqual(['lo']);
  const fallback=await readStatusIoCounters('missing0');
  expect(fallback.network?.interfaces).not.toContain('missing0');
 }
});
