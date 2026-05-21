const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'tournaments.json');

function ensureData() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify({ signups: [], currentSignupMessage: null, tournaments: [] }, null, 2));
  }
}

function loadData() {
  ensureData();
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}

function saveData(data) {
  ensureData();
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function addSignup(userId, username, teamName) {
  const data = loadData();
  const existing = data.signups.find(s => s.userId === userId);
  if (existing) {
    existing.role = 'player';
    existing.teamName = teamName;
    delete existing.partnerOf;
    saveData(data);
    return true;
  }
  data.signups.push({ userId, username, role: 'player', teamName });
  saveData(data);
  return true;
}

function addCoGM(ownerId, ownerName, partnerId, partnerName) {
  const data = loadData();
  const existingOwner = data.signups.find(s => s.userId === ownerId);
  if (!existingOwner) {
    data.signups.push({ userId: ownerId, username: ownerName, role: 'player', teamName: 'Sans équipe' });
  }
  const existingPartner = data.signups.find(s => s.userId === partnerId);
  if (existingPartner) {
    existingPartner.role = 'cogm';
    existingPartner.partnerOf = ownerId;
    if (!existingPartner.teamName) existingPartner.teamName = 'Sans équipe';
  } else {
    data.signups.push({ userId: partnerId, username: partnerName, role: 'cogm', partnerOf: ownerId, teamName: 'Sans équipe' });
  }
  saveData(data);
  return true;
}

function removeSignup(userId) {
  const data = loadData();
  const before = data.signups.length;
  data.signups = data.signups.filter(s => s.userId !== userId && s.partnerOf !== userId);
  saveData(data);
  return data.signups.length < before;
}

function getSignups() {
  const data = loadData();
  return data.signups;
}

function setCurrentSignupMessage(channelId, messageId) {
  const data = loadData();
  data.currentSignupMessage = { channelId, messageId };
  saveData(data);
}

function getCurrentSignupMessage() {
  const data = loadData();
  return data.currentSignupMessage;
}

function clearSignups() {
  const data = loadData();
  data.signups = [];
  saveData(data);
}

function shuffle(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
}

function generateGroups(participants, teamsCount = 32) {
  const players = participants
    .filter(p => p.role === 'player')
    .map(p => ({ userId: p.userId, username: p.username, teamName: p.teamName }));
  if (players.length < teamsCount) throw new Error(`Pas assez de participants (nécessite ${teamsCount}, trouvé ${players.length})`);
  const selected = players.slice(0, teamsCount);
  shuffle(selected);
  const groups = {};
  const numGroups = teamsCount / 4;
  for (let i = 0; i < numGroups; i++) {
    const groupName = String.fromCharCode(65 + i);
    groups[groupName] = selected.slice(i * 4, i * 4 + 4);
  }
  return groups;
}

module.exports = {
  addSignup,
  addCoGM,
  removeSignup,
  getSignups,
  setCurrentSignupMessage,
  getCurrentSignupMessage,
  clearSignups,
  generateGroups,
  loadData,
  saveData
};
