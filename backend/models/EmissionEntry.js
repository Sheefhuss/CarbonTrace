const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('EmissionEntry', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  userId: { type: DataTypes.UUID, allowNull: false },
  activityId: { type: DataTypes.UUID, allowNull: true },
  category: {
    type: DataTypes.ENUM('housing', 'transport', 'food', 'shopping', 'industrial', 'other'),
    allowNull: false,
  },
  subCategory: {
    type: DataTypes.STRING,
    comment: 'Catalog activity value, e.g. "Personal Car (Gasoline)", "Electricity (Grid)" (see utils/emissionFactors.js)',
  },
  quantity: {
    type: DataTypes.FLOAT,
    allowNull: false,
    validate: { min: 0 },
    comment: 'Raw value in `unit`, e.g. 50 (kWh), 200 (km), 1500 (INR)',
  },
  unit: {
    type: DataTypes.STRING,
    allowNull: false,
    comment: 'km | kWh | servings | INR (server-assigned from the catalog)',
  },
  emissionFactor: { type: DataTypes.FLOAT, allowNull: false, comment: 'kg CO2e per unit' },
  co2eKg: { type: DataTypes.FLOAT, allowNull: false, comment: 'quantity * emissionFactor' },
  factorSource: {
    type: DataTypes.STRING(255),
    comment: 'Provenance of the factor used, e.g. "catalog: DEFRA 2023 average petrol car"',
  },
  pointsAwarded: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
    comment: 'Points granted for this entry; refunded if the entry is deleted',
  },
  date: { type: DataTypes.DATEONLY, allowNull: false, defaultValue: DataTypes.NOW },
  notes: { type: DataTypes.TEXT },
  source: { type: DataTypes.ENUM('manual', 'api', 'import', 'quiz'), defaultValue: 'manual' },
  verifiedAt: { type: DataTypes.DATE },
  verifiedBy: { type: DataTypes.UUID },
}, {
  timestamps: true,
  indexes: [
    { fields: ['userId', 'date'] },
    { fields: ['userId', 'category'] },
    { fields: ['date'] },
  ],
});
