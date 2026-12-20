"""Synthetic browser fixtures only. Never fetch or modify production inventory."""
def property_fixture(id, code, name, location, tab='Off Lease', kind='Office'):
    lease = tab == 'Off Lease'
    return dict(id=id, propertyCode=code, dateAdded='2026-12-01', tab=tab,
                portfolio='Commercial', transactionType='Lease' if lease else 'Sale',
                projectName=name, location=location, propertyType=kind, subType=kind,
                carpetAreaSqFt=700, builtUpAreaSqFt=1000, priceMode='public',
                priceOrRent=50000 if lease else 10000000, rent=50000 if lease else None,
                priceSale=None if lease else 10000000, deposit=None, roiPercent=None,
                possession='Ready to Move', furnishing='Unfurnished', availabilityStatus='Available',
                verificationStatus='Verified', approvalStatus='Approved', archiveStatus='Active',
                lastVerifiedDate='2026-12-01', lastUpdated='2026-12-01T00:00:00Z', images=[], mediaItems=[], floor='', unitNumber='',
                ownerName='TLC Protected Owner', ownerPhone='', source='TLC Verified Inventory', remarks='', verifiedBy='TLC')

sample = property_fixture('cli-0068','CL-FIXTURE-01','Gera Imperium Alpha','Kharadi')
sample['projectId'] = 'prj-cp-0197'
other = property_fixture('fixture-02','CL-FIXTURE-02','Synthetic Business Park','Baner','Off Out')
inventory = dict(ok=True, items=[sample,other], count=2)
project = dict(id='prj-cp-0197', officialName='Gera Imperium Alpha', developerId='fixture-dev',
               developerName='Synthetic Developer', division='Commercial', category='Office',
               subcategory='Office', zone='East', locality='Kharadi', reraNumber='',
               verificationStatus='Developer Verified', constructionStatus='Completed',
               expectedPossession='', areaRange='700–1000 sq.ft', priceRange='', configurationsSummary='Office')
projects = dict(ok=True, projects=[project], count=1, centralMediaLibrary=[])
detail = dict(ok=True, property=sample, project=project, centralMediaLibrary=[])
gia = dict(ok=True, project=project, centralMedia=[], properties=[sample])
