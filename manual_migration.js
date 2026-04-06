const db = require('./models');

(async () => {
    try {
        console.log('Starting manual migration to add stateId column...');
        // Raw query to add the column and constraint directly
        await db.sequelize.query('ALTER TABLE "pfmsData" ADD COLUMN IF NOT EXISTS "stateId" varchar(15) REFERENCES "states"("Id") ON DELETE SET NULL ON UPDATE CASCADE', { logging: false });
        console.log('Migration completed successfully');
        process.exit(0);
    } catch (error) {
        if (error.message.includes('already exists')) {
            console.log('Column stateId already exists, skipping.');
            process.exit(0);
        }
        console.error('Migration failed:', error);
        process.exit(1);
    }
})();
