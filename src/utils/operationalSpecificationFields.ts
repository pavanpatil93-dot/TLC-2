export const unitSpecificationFields=[["pantryStatus","Pantry"],["powerBackupStatus","Power backup"],["waterSupplyStatus","Water supply"],["fireNocStatus","Fire NOC"],["occupancyCertificateStatus","Occupancy certificate (OC)"],["societyNocStatus","Society NOC"]] as const;
export const projectSpecificationFields=[["floorPlateDetails","Typical floor plate (area & basis)"],["parkingRatioDetails","Parking ratio"],["visitorParkingDetails","Visitor parking"],["powerBackupDetails","Power backup / DG"],["waterStpDetails","Water & STP"],["liftDetails","Lifts"],["hvacDetails","HVAC / ventilation"]] as const;
export const specificationStates=['','Not confirmed','Available','Not available','Not applicable'] as const;
export const legalEvidenceStates=['','Not confirmed','Document received','Verified by TLC','Not available','Not applicable'] as const;
export const developerStockStates=['','Unknown','Available','Sold Out'] as const;
export const legalSpecificationField=(key:string)=>['fireNocStatus','occupancyCertificateStatus','societyNocStatus'].includes(key);
