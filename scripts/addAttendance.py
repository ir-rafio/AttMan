import argparse

from client import TOKEN_LENGTH, TYPES, call_admin, random_string, run


def main():
    parser = argparse.ArgumentParser(
        description="Record a student's attendance without a slip.")
    parser.add_argument("classId")
    parser.add_argument("studentId")
    parser.add_argument("type", type=str.upper, choices=TYPES)
    args = parser.parse_args()
    token = random_string(TOKEN_LENGTH)
    result = call_admin("addAttendance", classId=args.classId, studentId=args.studentId,
                        type=args.type, token=token)
    print(f"Recorded {args.type} for {result['studentId']}. Token: {token}")


if __name__ == "__main__":
    run(main)
