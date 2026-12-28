#!/bin/sh
# Joins the memory control group whose procs file is the first argument, then runs the remaining arguments in this
# same process (exec keeps the pid), so the benchmarked server's memory is charged to the group from its first
# instruction. The arguments are only ever expanded inside double quotes: the shell never reads them as code.
procs_file=$1
shift
echo $$ > "$procs_file" && exec "$@"
