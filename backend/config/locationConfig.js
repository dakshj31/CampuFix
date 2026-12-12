/**
 * CampusFix Hierarchical Location & Complaint Type Configuration
 * Single source of truth for buildings, configurable floors per building,
 * and room-specific vs common-area complaint types.
 */

const BUILDING_FLOORS = {
  'Block A': ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor', 'Fourth Floor'],
  'Block B': ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor', 'Fourth Floor'],
  'Block C': ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor'],
  'Block D': ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor', 'Fourth Floor'],
  'Block E': ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor'],
  'Block F': ['Ground Floor', 'First Floor', 'Second Floor'],
  'Block G': ['Ground Floor', 'First Floor', 'Second Floor'],
  'Block H': ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor'],
  'CRPC Building': ['Ground Floor', 'First Floor', 'Second Floor'],
  'MBA Department': ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor'],
  'MCA Department': ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor'],
  'Library': ['Ground Floor', 'First Floor', 'Second Floor'],
};

const BUILDINGS = Object.keys(BUILDING_FLOORS);

const COMPLAINT_TYPES = [
  // Room-specific complaints (require Building + Floor + Room Number)
  { id: 'room-fan', label: 'Classroom fan not working', scope: 'room', requiresRoom: true },
  { id: 'room-ac', label: 'AC not working', scope: 'room', requiresRoom: true },
  { id: 'room-projector', label: 'Projector not working', scope: 'room', requiresRoom: true },
  { id: 'room-lights', label: 'Classroom lights not working', scope: 'room', requiresRoom: true },
  { id: 'room-furniture', label: 'Broken benches or desks', scope: 'room', requiresRoom: true },
  { id: 'room-lab', label: 'Computer lab issues', scope: 'room', requiresRoom: true },
  { id: 'room-electrical', label: 'Classroom electrical issues', scope: 'room', requiresRoom: true },
  { id: 'room-cleanliness', label: 'Classroom cleanliness', scope: 'room', requiresRoom: true },
  { id: 'room-other', label: 'Other room-specific issue', scope: 'room', requiresRoom: true },

  // Common-area complaints (require Building + Floor ONLY; no room number)
  { id: 'common-water-cooler', label: 'Water cooler not working', scope: 'common', requiresRoom: false },
  { id: 'common-washroom', label: 'Washroom issues', scope: 'common', requiresRoom: false },
  { id: 'common-corridor-clean', label: 'Corridor cleanliness', scope: 'common', requiresRoom: false },
  { id: 'common-drinking-water', label: 'Drinking water shortage', scope: 'common', requiresRoom: false },
  { id: 'common-corridor-lights', label: 'Corridor lighting', scope: 'common', requiresRoom: false },
  { id: 'common-staircase', label: 'Staircase maintenance', scope: 'common', requiresRoom: false },
  { id: 'common-dustbins', label: 'Common-area dustbins', scope: 'common', requiresRoom: false },
  { id: 'common-other', label: 'Other common-area issue', scope: 'common', requiresRoom: false },
];

function getComplaintTypeConfig(typeLabelOrId) {
  if (!typeLabelOrId) return null;
  const val = String(typeLabelOrId).trim().toLowerCase();
  return (
    COMPLAINT_TYPES.find(
      t => t.id.toLowerCase() === val || t.label.toLowerCase() === val
    ) || null
  );
}

function formatRoomDisplay(roomNumber) {
  if (!roomNumber) return '';
  const trimmed = String(roomNumber).trim();
  if (!trimmed) return '';
  if (/^(room|lab|hall)\b/i.test(trimmed)) return trimmed;
  return `Room ${trimmed}`;
}

function formatLocation(building, floor, roomNumber, legacyName = '') {
  if (building && floor) {
    const roomPart = formatRoomDisplay(roomNumber);
    return roomPart
      ? `${building} → ${floor} → ${roomPart}`
      : `${building} → ${floor}`;
  }
  if (building) return building;
  return legacyName || 'Unknown';
}

module.exports = {
  BUILDING_FLOORS,
  BUILDINGS,
  COMPLAINT_TYPES,
  getComplaintTypeConfig,
  formatRoomDisplay,
  formatLocation,
};
