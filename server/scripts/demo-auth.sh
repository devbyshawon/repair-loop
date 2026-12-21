# Run from the server directory:
# bash scripts/demo-auth.sh

BASE_URL="${BASE_URL:-http://localhost:5001}"
API="$BASE_URL/api"

echo ""
echo "REPAIRLOOP AUTH DEMO"
read -r -p "Customer full name: " FULL_NAME
read -r -p "Customer email: " EMAIL
read -r -p "Customer phone: " PHONE
read -r -s -p "Customer password: " PASSWORD
echo

echo ""
echo "1. Customer registration"

REGISTER_RESPONSE=$(curl -s -X POST "$API/auth/register" \
  -H "Content-Type: application/json" \
  -d "{
    \"fullName\": \"$FULL_NAME\",
    \"email\": \"$EMAIL\",
    \"phone\": \"$PHONE\",
    \"password\": \"$PASSWORD\",
    \"confirmPassword\": \"$PASSWORD\",
    \"acceptedTerms\": true
  }")

echo "$REGISTER_RESPONSE" | python3 -m json.tool

echo ""
echo "Check the customer's email for the verification link."
read -r -p "Paste the verification token: " VERIFICATION_TOKEN

echo ""
echo "2. Verify customer email"

curl -s -X POST "$API/auth/verify-email" \
  -H "Content-Type: application/json" \
  -d "{
    \"token\": \"$VERIFICATION_TOKEN\"
  }" | python3 -m json.tool

echo ""
echo "3. Customer login"

LOGIN_RESPONSE=$(curl -s -X POST "$API/auth/login" \
  -H "Content-Type: application/json" \
  -d "{
    \"email\": \"$EMAIL\",
    \"password\": \"$PASSWORD\"
  }")

echo "$LOGIN_RESPONSE" | python3 -m json.tool

echo ""
echo "CUSTOMER AUTH DEMO COMPLETED"

unset PASSWORD