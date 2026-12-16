\getenv app_password APP_DB_PASSWORD
CREATE USER lumina WITH PASSWORD :'app_password';
CREATE DATABASE lumina OWNER lumina;
CREATE DATABASE lumina_test OWNER lumina;
