package org.adscale.common;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

@Component
public class DatabaseCheck implements ApplicationRunner {
    private static final Logger LOG = LoggerFactory.getLogger(DatabaseCheck.class);
    private final DatabaseMapper mapper;

    public DatabaseCheck(DatabaseMapper mapper) {
        this.mapper = mapper;
    }

    @Override
    public void run(ApplicationArguments args) {
        String version = mapper.version();
        if (!version.startsWith("8.4.") || !mapper.validSchema()) {
            throw new IllegalStateException("Expected MySQL 8.4 and utf8mb4_0900_ai_ci schema");
        }
        LOG.info("Database check passed: MySQL {}", version);
    }

    @Mapper
    interface DatabaseMapper {
        @Select("SELECT VERSION()")
        String version();

        @Select("""
                SELECT EXISTS(SELECT 1 FROM information_schema.schemata
                  WHERE schema_name = DATABASE()
                    AND default_character_set_name = 'utf8mb4'
                    AND default_collation_name = 'utf8mb4_0900_ai_ci')
                """)
        boolean validSchema();
    }
}
