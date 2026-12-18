export var EBgsProfile;
(function (EBgsProfile) {
    EBgsProfile[EBgsProfile["Dungeon"] = 1] = "Dungeon";
    EBgsProfile[EBgsProfile["Cave"] = 2] = "Cave";
    EBgsProfile[EBgsProfile["Dwelling"] = 3] = "Dwelling";
    EBgsProfile[EBgsProfile["Village"] = 4] = "Village";
    EBgsProfile[EBgsProfile["City"] = 5] = "City";
    EBgsProfile[EBgsProfile["Realm"] = 6] = "Realm";
})(EBgsProfile || (EBgsProfile = {}));
export var EBgsGrid;
(function (EBgsGrid) {
    EBgsGrid[EBgsGrid["Square"] = 1] = "Square";
})(EBgsGrid || (EBgsGrid = {}));
export var EBgsCellKind;
(function (EBgsCellKind) {
    EBgsCellKind[EBgsCellKind["Empty"] = 0] = "Empty";
    EBgsCellKind[EBgsCellKind["Room"] = 1] = "Room";
    EBgsCellKind[EBgsCellKind["Passage"] = 2] = "Passage";
    EBgsCellKind[EBgsCellKind["Door"] = 3] = "Door";
    EBgsCellKind[EBgsCellKind["Blocked"] = 4] = "Blocked";
    EBgsCellKind[EBgsCellKind["Water"] = 5] = "Water";
    EBgsCellKind[EBgsCellKind["Bridge"] = 6] = "Bridge";
    EBgsCellKind[EBgsCellKind["Road"] = 7] = "Road";
    EBgsCellKind[EBgsCellKind["Plot"] = 8] = "Plot";
    EBgsCellKind[EBgsCellKind["Field"] = 9] = "Field";
    EBgsCellKind[EBgsCellKind["Mountain"] = 10] = "Mountain";
    EBgsCellKind[EBgsCellKind["Woods"] = 11] = "Woods";
})(EBgsCellKind || (EBgsCellKind = {}));
export var EBgsDenial;
(function (EBgsDenial) {
    EBgsDenial[EBgsDenial["InvalidRequest"] = 1] = "InvalidRequest";
    EBgsDenial[EBgsDenial["UnsupportedVersion"] = 2] = "UnsupportedVersion";
    EBgsDenial[EBgsDenial["Capacity"] = 3] = "Capacity";
    EBgsDenial[EBgsDenial["WorkLimit"] = 4] = "WorkLimit";
    EBgsDenial[EBgsDenial["Unsatisfied"] = 5] = "Unsatisfied";
    EBgsDenial[EBgsDenial["UnsupportedProfile"] = 6] = "UnsupportedProfile";
    EBgsDenial[EBgsDenial["Cancelled"] = 7] = "Cancelled";
    EBgsDenial[EBgsDenial["Unavailable"] = 8] = "Unavailable";
})(EBgsDenial || (EBgsDenial = {}));
export var EBgsDwellingEntryEdge;
(function (EBgsDwellingEntryEdge) {
    EBgsDwellingEntryEdge[EBgsDwellingEntryEdge["North"] = 0] = "North";
    EBgsDwellingEntryEdge[EBgsDwellingEntryEdge["South"] = 1] = "South";
})(EBgsDwellingEntryEdge || (EBgsDwellingEntryEdge = {}));
export var EBgsVillageBuilding;
(function (EBgsVillageBuilding) {
    EBgsVillageBuilding[EBgsVillageBuilding["House"] = 1] = "House";
    EBgsVillageBuilding[EBgsVillageBuilding["Workshop"] = 2] = "Workshop";
})(EBgsVillageBuilding || (EBgsVillageBuilding = {}));
export var EBgsRealmSiteKind;
(function (EBgsRealmSiteKind) {
    EBgsRealmSiteKind[EBgsRealmSiteKind["Village"] = 1] = "Village";
    EBgsRealmSiteKind[EBgsRealmSiteKind["City"] = 2] = "City";
    EBgsRealmSiteKind[EBgsRealmSiteKind["Dungeon"] = 3] = "Dungeon";
    EBgsRealmSiteKind[EBgsRealmSiteKind["Cave"] = 4] = "Cave";
    EBgsRealmSiteKind[EBgsRealmSiteKind["Dwelling"] = 5] = "Dwelling";
})(EBgsRealmSiteKind || (EBgsRealmSiteKind = {}));
