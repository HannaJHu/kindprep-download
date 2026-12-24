// Kindprep Beta keeps its files in its own folder, apart from any other Kindprep app on the same laptop.
const path = require('path');
const FOLDER = 'Kindprep Beta';
const userDataDir = (appDataPath) => path.join(appDataPath, FOLDER);
module.exports = { userDataDir, FOLDER };
