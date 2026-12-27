import argparse

from client import call_admin, run


def main():
    parser = argparse.ArgumentParser(description="Enroll students in a course.")
    parser.add_argument("courseId")
    parser.add_argument("studentId", nargs="+")
    args = parser.parse_args()
    result = call_admin("addEnrollment", courseId=args.courseId, studentIds=args.studentId)
    print(f"Enrolled {len(result['added'])} students.")
    if result["alreadyEnrolled"]:
        print(f"Already enrolled: {', '.join(result['alreadyEnrolled'])}")


if __name__ == "__main__":
    run(main)
