require('dotenv').config();
const { DataTypes } = require('sequelize');
const { sequelize } = require('./models');

(async () => {
  try {
    const qi = sequelize.getQueryInterface();
    const table = sequelize.models.EmissionEntry.getTableName();
    const cols = await qi.describeTable(table);

    if (!cols.factorSource) {
      await qi.addColumn(table, 'factorSource', { type: DataTypes.STRING(255), allowNull: true });
      console.log('added factorSource');
    }
    if (!cols.pointsAwarded) {
      await qi.addColumn(table, 'pointsAwarded', { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 });
      console.log('added pointsAwarded');
    }
    try {
      await qi.addIndex(table, ['userId', 'date', 'pointsAwarded'], { name: 'emission_user_date_points' });
    } catch { /* index already exists */ }
    console.log('migrate_v3 complete');
    process.exit(0);
  } catch (err) {
    console.error('migrate_v3 failed:', err);
    process.exit(1);
  }
})();
