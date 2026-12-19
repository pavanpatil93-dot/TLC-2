"""Deterministic synthetic browser fixtures: never posted to any TLC API."""
def public_listing(suffix='east', location='Kharadi', name='Fixture Office East', recorded=True):
    return {
        'id':'fixture-office-'+suffix,'propertyCode':'CLI-FIXTURE-'+suffix.upper(),
        'portfolio':'Commercial','tab':'Off Lease','transactionType':'Lease',
        'projectName':name,'location':location,'unitNumber':'','floor':'',
        'propertyType':'Office','subType':'','carpetAreaSqFt':560,'builtUpAreaSqFt':800,
        'priceOrRent':40000,'rent':40000,'priceSale':None,'deposit':None,'roiPercent':None,
        'priceMode':'public','askingPriceUnit':'INR','possession':'Immediate',
        'furnishing':'Bare Shell','availabilityStatus':'Available','verificationStatus':'Verified',
        'archiveStatus':'Active','approvalStatus':'Approved','ownerName':'TLC Protected Owner',
        'ownerPhone':'','remarks':'','source':'TLC Verified Inventory','verifiedBy':'',
        'lastVerifiedDate':'2026-12-19','lastUpdated':'2026-12-19','dateAdded':'2026-12-19',
        'images':[],'isLive':True,
        **({'googleMapsUrl':'https://www.google.com/maps/search/?api=1&query=18.55,73.95'} if recorded else {})
    }

def populated_inventory():
    items=[public_listing(),public_listing('west','Baner','Fixture Office West',False)]
    return {'ok':True,'count':len(items),'items':items}
