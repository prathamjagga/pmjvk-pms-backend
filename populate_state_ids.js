const db = require('./models');

(async () => {
    try {
        console.log('Starting population of stateId for existing records...');
        const states = await db.states.findAll({ logging: false });
        const stateMap = {};
        states.forEach(s => {
            stateMap[s.name.toLowerCase().trim()] = s.Id;
        });

        const pfmsRecords = await db.pfmsData.findAll({
            where: { stateId: null },
            logging: false
        });

        console.log(`Found ${pfmsRecords.length} records to update.`);

        for (const record of pfmsRecords) {
            if (record.stateName) {
                const matchedId = stateMap[record.stateName.toLowerCase().trim()];
                if (matchedId) {
                    record.stateId = matchedId;
                    await record.save({ logging: false });
                }
            }
        }

        console.log('Population completed successfully');
        process.exit(0);
    } catch (error) {
        console.error('Population failed:', error);
        process.exit(1);
    }
})();
